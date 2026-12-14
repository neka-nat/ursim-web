# URSim Web

[English](README.md) · [操作ガイド](docs/guide.ja.md) · [開発・貢献ガイド](CONTRIBUTING.md)

Universal Robots の e-Series を、Three.js で描画した 3D 作業環境で操作できる非公式の練習用シミュレーターです。ロボットを配置し、仮想ティーチペンダントで位置を教示して、部品の移載や箱の積み上げを練習できます。

![組立工場で部品の移載を行う UR5e と仮想ティーチペンダント](docs/factory.png)

対応機種は **UR3e、UR5e、UR10e、UR16e** です。ブラウザ内のシミュレーターに加え、ローカルで動く Universal Robots の公式 URSim と 3D 表示を連動させることもできます。

## クイックスタート

Node.js 22.14 以降、npm、WebGL 2 対応ブラウザを用意します。

```sh
git clone https://github.com/neka-nat/ursim-web.git
cd ursim-web
npm ci
npm run dev
```

Vite が表示する URL を開きます。通常は [http://127.0.0.1:5173](http://127.0.0.1:5173/) です。ペンダント下部の **▶** を押すと、最初の部品をつかんで移載します。**Esc** で停止できます。

- **ロボットを配置する**　左上で環境と機種を選び、「配置」を押します。
- **位置を教示する**　「新規… → 新規作成 → 位置を教示」を選び、ジョグ操作で姿勢を決めてから「位置を登録」を押します。
- **ファイルを実行する**　[サンプルスクリプト](examples/joints.script)を画面にドロップし、内容を確認してから **Ctrl+Enter** または **⌘+Enter** を押します。ファイルを開いただけでは動きません。

ペンダントの表示言語は「☰ → 設定 → 表示言語」で日本語と英語を切り替えられます。作業画面のメニューは日本語です。

## 実行方法

| モード | 操作画面と実行機能 | 起動方法 |
| --- | --- | --- |
| ブラウザ | ペンダントの主要画面を再現し、[URScript の一部](docs/guide.ja.md#urscript)に対応 | `npm run dev` または静的サイトを開く |
| オフライン | モデル、環境、サンプルを埋め込んだブラウザ版 | `npm run standalone` で生成した `release/URSim-Web.html` を開く |
| ローカルの公式 URSim | 公式の PolyScope 5 と e-Series 仮想コントローラーを使用 | [Docker のセットアップ](docs/guide.ja.md#公式-ursim-を使う)に従う |

公式 URSim は別途取得します。セッションを終了すると、一時コンテナと内部ファイルは破棄されます。

## Vercel にデプロイする

[Vercel にコピーしてデプロイ](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fneka-nat%2Fursim-web)するか、[自分のリポジトリをインポート](https://vercel.com/new)してルートディレクトリを選択します。[vercel.json](vercel.json) に Vite、`npm ci`、`npm run build:static`、出力先 `dist-static/` を設定済みです。環境変数やバックエンドの準備は不要です。

手元で同じ構成を試す場合は、`npm run build:static` に続けて `npm run preview:static` を実行します。Vercel 版ではブラウザ内で 3D 表示とスクリプトの実行を行います。Docker を使う公式 URSim 連携はローカルサーバー専用です。

## 再現範囲

把持、落下、積み重ねは近似計算です。実機への接続機能はありません。干渉、安全機能、サイクルタイム、プログラムの実機適合性の検証には使用できません。

## ライセンスとクレジット

本プロジェクト独自のコードには [MIT ライセンス](LICENSE)を適用しています。4 機種のモデルは [Universal Robots ROS 2 Description](https://github.com/UniversalRobots/Universal_Robots_ROS2_Description/tree/d2d53bb3dd80ff343852c01464474fd2aee18453) のメッシュを変換したもので、[BSD-3-Clause](public/licenses/ur-description.txt) に従います。[工場](https://polyhaven.com/a/machine_shop_02)と[倉庫](https://polyhaven.com/a/empty_warehouse_01)の環境マップは、Sergej Majboroda 氏による Poly Haven の CC0 素材です。その他のライブラリと素材については[第三者のライセンス表示](public/licenses/third-party.txt)を参照してください。

本プロジェクトは Universal Robots 社とは独立して開発しています。
