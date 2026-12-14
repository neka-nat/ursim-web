"""Bridge x11vnc inside an isolated container to docker exec stdio."""
import os
import select
import socket
import time

deadline = time.monotonic() + 35
while True:
    try:
        conn = socket.create_connection(("127.0.0.1", 5900), timeout=2)
        break
    except OSError:
        if time.monotonic() > deadline:
            raise
        time.sleep(0.25)

with conn:
    conn.settimeout(None)
    conn.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    while True:
        ready = select.select([conn, 0], [], [])[0]
        if conn in ready:
            view = memoryview(conn.recv(65536))
            if not view:
                break
            while view:
                view = view[os.write(1, view):]
        if 0 in ready:
            data = os.read(0, 65536)
            if not data:
                break
            conn.sendall(data)
