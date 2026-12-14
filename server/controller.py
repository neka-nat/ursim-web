"""Runs inside the disposable URSim container, using only loopback and stdio."""
import gzip
import json
import math
import os
import re
import socket
import struct
import sys
import threading
import time
import uuid
import xml.etree.ElementTree as xml
from pathlib import Path

FIELDS = ("actual_q,actual_TCP_pose,tcp_offset,actual_digital_output_bits,"
          "actual_digital_input_bits,robot_mode,safety_status,runtime_state,target_speed_fraction")
TYPES = b"VECTOR6D,VECTOR6D,VECTOR6D,UINT64,UINT64,INT32,INT32,UINT32,DOUBLE"
OUTPUT = struct.Struct(">B18dQQiiId")
LOCK = threading.Lock()


def send(kind, **payload):
    with LOCK:
        print(json.dumps(dict(type=kind, **payload), allow_nan=False), flush=True)


def connect(port):
    return socket.create_connection(("127.0.0.1", port), 3.0)


def exact(conn, size):
    result = bytearray()
    while len(result) < size:
        chunk = conn.recv(size - len(result))
        if not chunk:
            raise ConnectionError("URSim disconnected")
        result.extend(chunk)
    return result


def packet(conn):
    size, kind = struct.unpack(">Hc", exact(conn, 3))
    if size < 3:
        raise ValueError("Invalid RTDE length")
    return kind, exact(conn, size - 3)


def request(conn, code, data=b""):
    conn.sendall(struct.pack(">Hc", len(data)+3, code) + data)
    while True:
        kind, reply = packet(conn)
        if kind == code:
            return reply
        if kind != b"M":
            raise ValueError("Unexpected RTDE packet")


def handshake():
    conn = connect(30004)
    try:
        if request(conn, b"V", struct.pack(">H", 2)) != b"\x01":
            raise ValueError("RTDE v2 required")
        recipe = request(conn, b"O", struct.pack(">d", 30.0) + FIELDS.encode())
        if recipe[1:] != TYPES or recipe[0] == 0:
            raise ValueError("Incompatible URSim output recipe: " + str(recipe))
        if request(conn, b"S") != b"\x01":
            raise ValueError("Cannot start output recipe")
        return conn, recipe[0]
    except Exception:
        conn.close()
        raise


def dashboard(command):
    with connect(29999) as conn:
        conn.recv(4096)
        conn.sendall(command.encode("ascii") + b"\n")
        return conn.recv(4096).decode("utf-8", "replace").strip()


def script_text(source):
    """PolyScope embeds Script nodes in its own top-level program. A complete
    no-argument def therefore needs an entry call, unlike loose statements."""
    source = source.replace("\r\n", "\n").replace("\r", "\n").strip()
    significant = [s.strip() for s in source.splitlines() if s.strip() and not s.lstrip().startswith(("#", "$"))]
    if not significant or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", source):
        raise ValueError("URScript の内容を確認してください")
    first = re.match(r"^def\s+([A-Za-z_]\w*)\s*\(\s*\)\s*:", significant[0])
    if first and re.fullmatch(r"end\s*(#.*)?", significant[-1]):
        depth = 0
        for statement in significant:
            if depth == 0 and not re.match(r"^(def|thread)\s+", statement):
                break
            if re.match(r"^(def|thread|if|while)\b", statement):
                depth += 1
            if re.fullmatch(r"end\s*(#.*)?", statement):
                depth -= 1
        else:
            if depth == 0:
                source += "\n" + first.group(1) + "()"
    return source + "\n"


def save_program(source):
    """Create a single-run program in the disposable simulator's own directory.
    Only generated names are used. XML content is escaped by ElementTree.
    A loaded program lets PolyScope pause and resume from the same position."""
    folder = Path("/ursim/programs")
    suffix = uuid.uuid4().hex[:8]
    name = "WebTask_" + suffix
    path = folder / ("Source_" + suffix + ".script")
    text = script_text(source)
    reported = dashboard("PolyscopeVersion")
    version = re.search(r"\b5\.\d+\.\d+(?:\.\d+)?\b", reported)
    if not version:
        raise ValueError("PolyScope 5 のバージョンを取得できません。")
    program = xml.Element("URProgram", name=name, directory=".", installation="default",
                          createdIn=version.group(), lastSavedIn=version.group())
    main = xml.SubElement(xml.SubElement(program, "children"), "MainProgram",
                          runOnlyOnce="true", useActiveTCP="true", motionType="MoveJ",
                          speed="1.05", acceleration="1.4")
    script = xml.SubElement(xml.SubElement(main, "children"), "Script", type="File")
    xml.SubElement(script, "cachedContents").text = text
    xml.SubElement(script, "file", {"resolves-to": "file"}).text = str(path)
    with path.open("x", encoding="utf-8") as f:
        f.write(text)
    with (folder / (name + ".urp")).open("xb") as f:
        f.write(gzip.compress(xml.tostring(program, encoding="utf-8")))
    return name + ".urp"


def send_program(source, cancel):
    try:
        if "RUNNING" not in dashboard("robotmode"):
            raise ValueError("PolyScope の初期化画面で ON → START を押してください。")
        if not dashboard("isProgramSaved").lower().startswith("true"):
            raise ValueError("ペンダントで編集中のプログラムを保存してから実行してください。")
        if not dashboard("programState").startswith("STOPPED"):
            raise ValueError("実行中のプログラムを停止してください。")
        filename = save_program(source)
        if cancel.is_set():
            return
        result = dashboard("load " + filename)
        if not result.startswith("Loading program:") or filename not in dashboard("get loaded program"):
            raise ValueError("プログラムを開けません。PolyScope の画面を確認してください。")
        if cancel.wait(0.2):
            return
        if not dashboard("programState").startswith("STOPPED") or cancel.is_set():
            raise ValueError("実行要求を中止しました。")
        reply = dashboard("play")
        if cancel.is_set():
            dashboard("stop")
        elif "Starting program" in reply:
            send("log", message=filename + " を実行します")
        else:
            raise ValueError("起動できません。ペンダントのプログラムとログを確認してください。")
    except (OSError, ValueError, TypeError) as exc:
        send("error", message="URSim: " + str(exc)[:180])


def commands():
    worker = None
    cancel = threading.Event()
    for line in sys.stdin:
        try:
            msg = json.loads(line)
            kind = msg["type"]
            if kind == "script":
                if worker and worker.is_alive():
                    raise ValueError("読込中です。")
                cancel = threading.Event()
                worker = threading.Thread(target=send_program, args=(msg["source"], cancel), daemon=True)
                worker.start()
            elif kind in ("stop", "pause", "resume"):
                if kind == "stop":
                    cancel.set()
                if kind == "resume" and not dashboard("programState").startswith("PAUSED"):
                    raise ValueError("再開できるプログラムがありません。")
                reply = dashboard("play" if kind == "resume" else kind)
                failed = kind != "stop" and any(x in reply.lower() for x in ("failed", "not allowed", "not understood"))
                send("error" if failed else "log", message=reply)
        except (OSError, ValueError, KeyError, TypeError) as exc:
            send("error", message="URSim: " + str(exc)[:180])
    cancel.set()
    os._exit(0)


def stream():
    deadline = time.monotonic() + 75
    while True:
        try:
            # PolyScope applies the initial installation during startup. Avoid the
            # transient RTDE connection before that controller restart.
            mode = dashboard("robotmode")
            if any(state in mode for state in ("DISCONNECTED", "NO_CONTROLLER", "BOOTING")):
                raise ConnectionError("Waiting for PolyScope")
            conn, recipe = handshake()
            break
        except (ValueError, OSError):
            if time.monotonic() > deadline:
                raise
            time.sleep(0.5)
    threading.Thread(target=commands, daemon=True).start()
    last, when = None, 0.0
    with conn:
        while True:
            kind, data = packet(conn)
            if kind != b"U":
                continue
            vals = OUTPUT.unpack(data)
            if vals[0] != recipe or not all(map(math.isfinite, vals)):
                continue
            now = time.monotonic()
            if vals == last and now - when < 1:
                continue
            last, when = vals, now
            state = vals[23]
            frame = dict(q=vals[1:7], tcp=vals[7:13], offset=vals[13:19],
                         outputs=vals[19], inputs=vals[20], mode=vals[21],
                         safety=vals[22], running=state in (2, 5),
                         paused=state in (3, 4), speed=vals[24])
            send("feedback", frame=frame)


if __name__ == "__main__":
    try:
        stream()
    except Exception as exc:
        send("failed", message="URSim RTDE: " + str(exc)[:180])
        sys.exit(1)
