# User guide

[Home](../README.md) · [日本語](guide.ja.md)

The built-in simulator starts with a UR5e in the assembly cell. The arm stays still until you jog it or run a program. To set the pendant language to English, open **☰ → 設定 → 表示言語 → English → OK**. This guide uses the English pendant labels and the Japanese workspace labels.

## Run a pick-and-place cycle

1. Press **▶** at the bottom of the pendant. The gripper closes on the first part and carries it to the target fixture.
2. Press **Ⅱ** to pause and **▶** to resume. Use **■** or **Esc** to stop.
3. When **移載完了** appears, choose **ワークを戻す** to reset the parts. Use the reset icon at the lower left to restore both the arm and the parts.

To stack boxes, select **物流倉庫** at the top left, then choose **URScript → サンプル → 3 個の積み上げ → 実行**. The counter shows how many boxes have reached the pallet.

![Three cartons stacked on the pallet beside a UR3e in the warehouse](warehouse.png)

## Set up the workcell

| Task | Controls |
| --- | --- |
| Change the scene | Select **組立工場** for assembly or **物流倉庫** for the warehouse. Choose the robot model beside it. |
| Place the robot | Select **配置**, click or drag on the tabletop, adjust X, Y and rotation, then select **配置を確定**. **初期位置** restores the original mount. |
| Inspect a pose | Drag to orbit, right-drag to pan and scroll to zoom. On a touch screen, drag with one finger or use two fingers to pan and zoom. |
| Check the tool path | Use the bottom-left view selector, TCP axes and trace controls. |
| Open the pendant | Toggle **ペンダント** or click the pendant on its stand. Use the diagonal arrows on the case to enlarge it. |

Changing the cell or model resets the mount. The built-in transfer programs recalculate their targets for the new mount. A reachability message applies to the sample targets. Positions in your own scripts and taught programs stay in robot base coordinates.

## Teach and replay a program

1. Select **New… → Create**. This replaces the current program. Save any edits you want to keep first.
2. In **Program**, choose **MoveJ** for joint interpolation or **MoveL** for a straight tool path. Select **Teach position**.
3. Press and hold a blue arrow in **Move**. The left controls move or rotate the tool center point (TCP). The right controls jog individual joints. Release to stop. You can also enter a numeric target and hold **Move**.
4. Select **Set waypoint**. Add more points, a **Wait**, or a **Set** command for a digital output. DO0 closes the parallel gripper when on and opens it when off.
5. Select a command in the tree to change its values. Select **Apply** after editing rates or wait times. **Update position** replaces the selected target with the current pose.
6. Press **▶** to replay the program. Use **Save… → Save** to download a `.script` file. Save before reloading the page.

The **Feature** selector changes the jog frame. **Base** follows the arm mount, **Tool** follows the active TCP, and **View** follows the workcell camera heading. **Freedrive** lets you drag the tool in the 3D scene. Under **Installation** you can choose the gripper or bare flange, set the TCP and payload, and store a home pose. The default gripper's finger center is 145 mm along tool Z from the flange.

In the built-in simulator, pressing the red button latches a simulated emergency stop. Press it again, then use **ON → START → Exit** to reinitialize. Losing window focus ends manual jogging and pauses a running browser program.

## URScript

Open **URScript → 読み込む** or drop a UTF-8 `.script`, `.urscript` or `.txt` file up to 256 KiB onto the page. In browser mode, the editor checks syntax and reports unsupported calls with line numbers. Select **実行** or press **Ctrl+Enter** or **⌘+Enter** to run. Use the download icon to save edits.

| Example | What to observe |
| --- | --- |
| [joints.script](../examples/joints.script) | The base joint rotates 25° and returns. |
| [linear.script](../examples/linear.script) | The TCP rises 60 mm along base Z and returns. |
| [io.script](../examples/io.script) | DO0 pulses three times. Watch the fingers and the I/O tab. |

The pendant displays lengths in millimeters, joint angles in degrees and rotation vectors in radians. MoveJ rates use °/s and °/s². MoveL rates use mm/s and mm/s². URScript uses meters and radians.

Browser mode supports `movej`, `movel`, `movec`, `sleep`, digital and analog I/O, TCP settings, pose transformations, functions, conditions and loops. See the [parser](../src/sim/parser.ts) and [interpreter](../src/sim/interpreter.ts) for the available calls and arguments.

- Browser trajectories stop at each target. Blend radii are treated as zero. The app approximates `movep`, `servoj`, `speedj` and `speedl`.
- The interpreter has a 200,000-step limit and does not implement threads, external communication, force control, real-time control or URCaps.
- Both modes approximate grasping, falling and stacking. They cannot establish that a motion is collision-free or safe on a physical robot.

## Local URSim

This mode uses the official PolyScope 5 screen inside the simulated pendant. It requires Docker and a local checkout. The static site and the offline HTML run browser mode only.

1. Start Docker and download the [official e-Series image](https://docs.universal-robots.com/Universal_Robots_ROS2_Documentation/doc/ur_client_library/doc/setup/ursim_docker.html). Run the following from the project root.

   ```sh
   docker pull universalrobots/ursim_e-series
   npm ci
   npm run build
   npm start
   ```

2. Open [http://127.0.0.1:4173](http://127.0.0.1:4173/). Choose the robot, scene and mount, then select **ブラウザ → 公式 URSim** at the bottom right.
3. Review the initial configuration on the virtual pendant. In the English PolyScope 5.25.2 image, the initial dialog is **Confirm Safety Configuration**. Use **Power off → ON → START → Exit** to start the simulated arm. Open **Move** and jog a joint. Select **Base** to compare the coordinates with the workspace status bar.
4. Teach directly in PolyScope or open **URScript** in the workspace. Save any program being edited in PolyScope before running a file. The editor loads a temporary single-run program with a [Script node](https://www.universal-robots.com/developer/urscript/) and the default installation. Use a sequence of statements or a program starting with a no-argument `def`. The editor accepts URScript source only, including when using this mode.
5. To change cells or return to browser mode, select **公式 URSim → ブラウザ → 終了して切り替え**.

**Session files are temporary.** Ending a session, reloading, losing the connection or pressing the red button discards the container and its files. The web editor downloads only its own source. It cannot export a program taught inside PolyScope. Losing focus requests a stop in URSim.

The local server accepts one session at a time on loopback. It starts the locally installed image with networking disabled, without host bind mounts or published ports. The virtual controller supplies joint positions, TCP and I/O through [RTDE](https://docs.universal-robots.com/tutorials/communication-protocol-tutorials/rtde-guide.html). The app has no physical robot connection.

If the launch button is disabled, check that you opened the local server and stopped the current program. If startup fails, check Docker and the image tag with `docker image inspect universalrobots/ursim_e-series`. A separate installation of URSim is not included in this repository.
