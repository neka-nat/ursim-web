# Contributing to URSim Web

Use Node.js 22.14 or newer and npm. Start with `npm ci` and `npm run dev`. The browser simulator runs without Docker. You can change the pendant language under **☰ → 設定 → 表示言語**.

## Project layout

| Path | What lives here |
| --- | --- |
| [src/scene](src/scene) | Three.js workcells, models, lighting, cameras and picking |
| [src/sim](src/sim) | Kinematics, trajectories, workpieces and the URScript interpreter |
| [src/components](src/components) | React controls, teach pendant and code editor |
| [server](server) | Loopback-only Docker and PolyScope integration |
| [examples](examples) | Programs shared by the editor and tests |

## Test a change

Run `npm test` for the simulation and bridge tests. Both builds run the TypeScript checker. The browser tests use Playwright Chromium with software WebGL.

```sh
npx playwright install chromium
npm run build
npm run test:browser
npm run build:static
npm run test:static
npm run standalone
npm run test:standalone
```

Use the test that matches the affected mode. For changes to the local controller, follow the [URSim setup](docs/guide.md#local-ursim), then run `npm run test:ursim -- UR5e factory` after building. This optional test creates a disposable simulator. Its UI coordinates assume the English PolyScope 5.25.2 desktop. No physical robot is needed.

## Models and dependencies

The repository includes the GLB models and environment maps. To regenerate them, install Python 3, NumPy and PyYAML, then run `python3 scripts/fetch-assets.py` followed by `python3 scripts/build-models.py`. The [source revision](scripts/fetch-assets.py) and [asset notices](public/licenses/third-party.txt) identify the inputs. Check the license for each new mesh before adding it. Universal Robots publishes several models under different terms.

Run `npm run licenses` after updating bundled dependencies. Include the updated lockfile and relevant notices.

## Submit a change

Explain what changed and how to try it. Include a small regression test for behavior changes or a screenshot for changes to the workcell or pendant. Keep the [English](README.md) and [Japanese](README.ja.md) instructions consistent when controls or commands change. Leave personal programs, credentials and controller data out of examples and screenshots.
