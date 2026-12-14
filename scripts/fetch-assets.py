"""Download fixed upstream input meshes and CC0 lighting maps. Python 3 + PyYAML."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen
from time import sleep
import yaml

ROOT = Path(__file__).resolve().parents[1]
REV = "d2d53bb3dd80ff343852c01464474fd2aee18453"
RAW = f"https://raw.githubusercontent.com/UniversalRobots/Universal_Robots_ROS2_Description/{REV}/"
CACHE = ROOT / ".internal" / "ur"
ROBOTS = ["ur3e", "ur5e", "ur10e", "ur16e"]


def get(url, destination):
    if destination.is_file():
        return
    for attempt in range(4):
        try:
            request = Request(url, headers={"User-Agent": "ursim-web/0.1 (local scene assets)"})
            with urlopen(request, timeout=90) as response:
                data = response.read()
            destination.parent.mkdir(exist_ok=True, parents=True)
            destination.write_bytes(data)
            print(destination.relative_to(ROOT), len(data), flush=True)
            break
        except OSError:
            if attempt == 3:
                raise
            sleep(2 ** attempt)


def source(path):
    get(RAW + path, CACHE / path)


if __name__ == "__main__":
    with ThreadPoolExecutor(5) as pool:
        files = [pool.submit(source, f"config/{model}/{kind}.yaml") for model in ROBOTS
                 for kind in ["visual_parameters", "default_kinematics", "joint_limits"]]
        files.append(pool.submit(get, RAW + "LICENSE", ROOT / "public/licenses/ur-description.txt"))
        files.append(pool.submit(source, "README.md"))
        for future in files:
            future.result()
        paths = set()
        for model in ROBOTS:
            text = (CACHE / f"config/{model}/visual_parameters.yaml").read_text()
            for link in yaml.safe_load(text.replace("!degrees ", ""))["mesh_files"].values():
                paths.add(link["visual"]["mesh"]["path"])
        files = [pool.submit(source, path) for path in sorted(paths)]
        for asset in ["machine_shop_02", "empty_warehouse_01"]:
            size = "2k" if asset == "machine_shop_02" else "1k"
            url = f"https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/{size}/{asset}_{size}.hdr"
            files.append(pool.submit(get, url, ROOT / f"public/env/{asset}.hdr"))
        for future in files:
            future.result()
