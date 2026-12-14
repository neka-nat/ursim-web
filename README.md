# URSim Web

[日本語](README.ja.md) · [User guide](docs/guide.md) · [Contributing](CONTRIBUTING.md)

Practice teaching a Universal Robots e-Series arm in a 3D workcell. Place a robot, jog its joints with the virtual teach pendant, and run a URScript program to move parts or stack boxes. The scene runs in your browser with Three.js.

![UR5e above a fixture in the assembly cell, with the virtual teach pendant open](docs/factory.png)

URSim Web is an independent training project. It supports the **UR3e, UR5e, UR10e and UR16e**. You can use the built-in simulator or connect the 3D scene to a local copy of Universal Robots' URSim.

## Quick start

Use Node.js 22.14 or later, npm, and a browser with WebGL 2.

```sh
git clone https://github.com/neka-nat/ursim-web.git
cd ursim-web
npm ci
npm run dev
```

Open the URL printed by Vite, usually [http://127.0.0.1:5173](http://127.0.0.1:5173/). Press **▶** at the bottom of the pendant to run the first pick-and-place cycle. Press **Esc** to stop.

The interface starts in Japanese. To switch the simulated pendant to English, choose **☰ → 設定 → 表示言語 → English → OK**. The surrounding workspace controls stay in Japanese.

- **Place an arm** with the environment and model selectors at the top left, then choose **配置**.
- **Teach a waypoint** with **New… → Create → Teach position**, jog the arm, then choose **Set waypoint**.
- **Run a file** by dropping a [sample script](examples/joints.script) onto the page. Review the code and press **Ctrl+Enter** or **⌘+Enter**. Opening a file never starts motion.

## Choose how to run it

| Mode | Pendant and program execution | How to start |
| --- | --- | --- |
| Browser | Simulated pendant and a [subset of URScript](docs/guide.md#urscript) | `npm run dev` or a static deployment |
| Offline | Browser mode with embedded models, environments and samples | Run `npm run standalone`, then open `release/URSim-Web.html` |
| Local URSim | The original PolyScope 5 interface and a virtual e-Series controller | Follow the [Docker setup](docs/guide.md#local-ursim) |

The official simulator is a separate download. Its temporary container and the files inside it are discarded when the session ends.

## Deploy to Vercel

[Deploy a copy on Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fneka-nat%2Fursim-web) or [import your own repository](https://vercel.com/new) and select its root directory. The included [vercel.json](vercel.json) uses Vite, runs `npm ci` and `npm run build:static`, and serves `dist-static/`. No environment variables or backend services are required.

To preview the same browser-only build locally, run `npm run build:static` followed by `npm run preview:static`. Vercel hosts the 3D workcells and runs scripts in the visitor's browser. The Docker integration is available only on a local server.

## Simulation limits

Grasping, falling and stacking are approximate. The app does not connect to physical robots. Use it for practice only. It cannot validate collisions, safety functions, cycle times or a program's suitability for a real robot.

## License and credits

The project's original code is available under the [MIT License](LICENSE). The four robot models are converted from [Universal Robots ROS 2 Description](https://github.com/UniversalRobots/Universal_Robots_ROS2_Description/tree/d2d53bb3dd80ff343852c01464474fd2aee18453) under [BSD-3-Clause](public/licenses/ur-description.txt). The [factory](https://polyhaven.com/a/machine_shop_02) and [warehouse](https://polyhaven.com/a/empty_warehouse_01) environment maps are by Sergej Majboroda, via Poly Haven (CC0). See [third-party notices](public/licenses/third-party.txt) for the bundled libraries and assets.

This project is unaffiliated with Universal Robots. Universal Robots, URSim and PolyScope are trademarks of their respective owners.
