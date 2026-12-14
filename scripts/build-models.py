"""Bake the visual offsets from ur_description into seven movable link meshes.
Run after fetch-assets.py with Python 3, numpy, PyYAML. The GLBs use the
controller's Z-up link frames so the app can apply each joint matrix directly.
"""
from collections import defaultdict
from pathlib import Path
import json
import struct
import xml.etree.ElementTree as ET

import numpy as np
import yaml

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / ".internal/ur"
MATERIALS = {
    "JointGrey": ([0.13, 0.15, 0.17, 1], 0.48, 0.33),
    "LinkGrey": ([0.75, 0.79, 0.83, 1], 0.72, 0.30),
    "URBlue": ([0.125, 0.47, 0.78, 1], 0.10, 0.29),
    "Black": ([0.018, 0.022, 0.027, 1], 0.25, 0.41),
}


def read_mesh(spec):
    dae = SRC / spec["visual"]["mesh"]["path"]
    xml = ET.parse(dae)
    for e in xml.iter():
        e.tag = e.tag.split("}")[-1]
    assert xml.findtext(".//up_axis") == "Z_UP"
    offset = spec["mesh_offset"]
    transform = np.eye(4)
    for axis, key in enumerate(("roll", "pitch", "yaw")):
        angle = np.deg2rad(offset[key])
        co, si = np.cos(angle), np.sin(angle)
        rot = np.roll([[1, 0, 0], [0, co, -si], [0, si, co]], (axis, axis), axis=(0, 1))
        transform[:3, :3] = rot @ transform[:3, :3]
    transform[:3, 3] = [offset[k] for k in "xyz"]
    parts = defaultdict(list)
    for node in xml.findall(".//visual_scene/node"):
        ref = node.find("instance_geometry")
        if ref is None:
            continue
        matrix = transform @ np.fromstring(node.findtext("matrix"), sep=" ").reshape(4, 4)
        mesh = xml.find(f".//geometry[@id='{ref.get('url')[1:]}']/mesh")
        vertices = mesh.find("vertices/input").get("source")[1:]
        coords = mesh.findtext(f"source[@id='{vertices}']/float_array")
        xyz = np.fromstring(coords, sep=" ").reshape(-1, 3)
        xyz = xyz @ matrix[:3, :3].T + matrix[:3, 3]
        for faces in mesh.findall("polylist") + mesh.findall("triangles"):
            if faces.find("vcount") is not None:
                assert set(faces.findtext("vcount").split()) == {"3"}
            indexes = np.fromstring(faces.findtext("p"), sep=" ", dtype=np.int32)
            stride = max(int(a.get("offset")) for a in faces.findall("input")) + 1
            col = int(faces.find("input[@semantic='VERTEX']").get("offset"))
            idx = indexes.reshape(-1, stride)[:, col].reshape(-1, 3)
            parts[faces.get("material").removesuffix("-material")].append(xyz[idx])
    assert parts, dae
    return parts


def smooth(triangles):
    # Angle-weighted normals. Weld CAD seams but retain sharp machined edges.
    points, mapping = np.unique(np.round(triangles.reshape(-1, 3), 6), axis=0, return_inverse=True)
    faces = mapping.reshape(-1, 3)
    a, b, c = points[faces].transpose(1, 0, 2)
    normals = np.cross(b - a, c - a)
    lengths = np.linalg.norm(normals, axis=1)
    faces = faces[lengths > 1e-12]
    normals = normals[lengths > 1e-12] / lengths[lengths > 1e-12, None]
    tri = points[faces]
    p, q = np.roll(tri, 1, axis=1) - tri, np.roll(tri, -1, axis=1) - tri
    angles = np.arctan2(np.linalg.norm(np.cross(p, q), axis=2), np.sum(p * q, axis=2))
    ids = faces.ravel()
    flat = np.repeat(normals, 3, axis=0)
    weighted = flat * angles.reshape(-1, 1)
    smooth_n = np.zeros_like(flat)
    order = np.argsort(ids)
    starts = np.cumsum(np.bincount(ids)) - np.bincount(ids)
    counts = np.bincount(ids)[ids]
    for k in range(counts.max()):
        mask = np.flatnonzero(counts > k)
        neighbor = order[starts[ids[mask]] + k]
        ok = np.sum(flat[mask] * flat[neighbor], axis=1) > 0.74
        smooth_n[mask[ok]] += weighted[neighbor[ok]]
    smooth_n /= np.maximum(1e-15, np.linalg.norm(smooth_n, axis=1)[:, None])
    rows, indices = np.unique(np.c_[points[ids], np.round(smooth_n, 4)], axis=0, return_inverse=True)
    return rows[:, :3], rows[:, 3:], indices.ravel()


def export(model):
    params = (SRC / "config" / model / "visual_parameters.yaml").read_text()
    spec = yaml.safe_load(params.replace("!degrees ", ""))["mesh_files"]
    data = bytearray()
    views, accessors, meshes, nodes = [], [], [], []
    gltf = {"asset": {"version": "2.0", "generator": "ursim-web/build-models",
                      "copyright": "Universal Robots A/S, BSD 3-Clause (see ur-description.txt)"},
            "scene": 0, "scenes": [{"nodes": list(range(7))}], "nodes": nodes,
            "meshes": meshes, "accessors": accessors, "bufferViews": views, "materials": [
                {"name": name, "pbrMetallicRoughness": {
                    "baseColorFactor": rgb, "metallicFactor": m, "roughnessFactor": r}}
                for name, (rgb, m, r) in MATERIALS.items()]}

    def store(arr, indices=False):
        values = arr.astype("<u2" if indices else "<f4")
        if indices:
            assert arr.max() < 65535
        views.append({"buffer": 0, "byteOffset": len(data), "byteLength": values.nbytes,
                      "target": 34963 if indices else 34962})
        data.extend(values.tobytes())
        data.extend(bytes(-len(data) % 4))
        accessors.append({"bufferView": len(views) - 1, "count": len(values),
                          "componentType": 5123 if indices else 5126, "type": "SCALAR" if indices else "VEC3",
                          "min": np.atleast_1d(values.min(axis=0)).tolist(),
                          "max": np.atleast_1d(values.max(axis=0)).tolist()})
        return len(accessors) - 1

    count = 0
    for name, link in spec.items():
        primitives = []
        nodes.append({"name": name, "mesh": len(meshes)})
        meshes.append({"name": name, "primitives": primitives})
        for material, tris in read_mesh(link).items():
            pos, n, indices = smooth(np.concatenate(tris))
            primitives.append({"material": list(MATERIALS).index(material),
                               "attributes": {"POSITION": store(pos), "NORMAL": store(n)},
                               "indices": store(indices, True)})
            count += len(indices) // 3
    gltf["buffers"] = [{"byteLength": len(data)}]
    content = json.dumps(gltf, separators=(",", ":")).encode()
    content += b" " * (-len(content) % 4)
    destination = ROOT / f"public/robots/{model}.glb"
    destination.parent.mkdir(exist_ok=True, parents=True)
    with destination.open("wb") as f:
        f.write(struct.pack("<4sIIII", b"glTF", 2, 28 + len(data) + len(content), len(content), 0x4e4f534a))
        f.write(content)
        f.write(struct.pack("<II", len(data), 0x004e4942))
        f.write(data)
    print(model, count, "triangles", destination.stat().st_size, "bytes")


if __name__ == "__main__":
    for robot in ["ur5e", "ur10e", "ur16e", "ur3e"]:
        export(robot)
