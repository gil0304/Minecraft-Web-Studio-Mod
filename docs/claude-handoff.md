# MineWeb Studio Handoff

最終更新: 2026-06-12

このドキュメントは、現在の MineWeb Studio の構成・仕様・実装状況を、別エージェントに引き継ぐための要約です。

## 目的

MineWeb Studio は、Minecraft ワールド内に設置した PC / Monitor から、Web サイト制作向けのミニOSを開ける Fabric Mod です。

主な体験:

- Minecraft内に `MineWeb PC` を置く
- PCを右クリックして MCEF ブラウザ画面を開く
- React製の MineWeb OS で HTML / CSS / JS を編集する
- 内蔵Browserで `mineweb://` プレビューを見る
- Monitor を PC にリンクして、PCの表示先として使う

## リポジトリ構成

```text
MineWebStudio/
  mineweb-os/                 React + Vite + TypeScript frontend
    src/App.tsx               MineWeb OS本体。主要ロジックはここに集中
    src/App.css               OS/UIスタイル
    src/index.css             リセット/ルートCSS
    package.json              frontend scripts/dependencies
    dist/                     npm run build の成果物

  mod/                        Fabric 1.21.4 mod
    build.gradle              Fabric Loom + MCEF + frontend dist 同梱設定
    gradle.properties         Minecraft/Fabric/Mod version
    src/main/java/com/ryogo/mineweb/
      MineWebStudio.java      mod entrypoint
      block/                  PC/Monitor block + block entity
      bridge/                 local HTTP bridge server
      client/                 MCEF client entry + screen open hooks
      registry/               blocks/block entities registration
      storage/                Java側ファイル/プロジェクト保存
      util/                   JSON/link helper
    src/main/resources/
      assets/mineweb_studio/  textures/models/lang/items/blockstates
      data/mineweb_studio/    recipes/loot tables
      fabric.mod.json

  docs/
    claude-handoff.md         this document
```

## 技術スタック

Frontend:

- React `19.2.6`
- TypeScript `~6.0.2`
- Vite `8.0.x`
- Monaco Editor `0.55.1`
- ESLint

Mod:

- Minecraft `1.21.4`
- Fabric Loader `0.19.3`
- Fabric API `0.119.4+1.21.4`
- Java `21`
- MCEF `2.1.6-1.21.4`
- Fabric Loom Remap plugin

## ビルド/実行

Frontend dev:

```bash
cd mineweb-os
npm run dev -- --host 127.0.0.1
```

Frontend production build:

```bash
cd mineweb-os
npm run lint
npm run build
```

Mod build:

```bash
cd mod
./gradlew build
```

最新jar:

```text
mod/build/libs/mineweb_studio-1.0.0.jar
```

`mod/build.gradle` の `processResources` で `../mineweb-os/dist` を `mineweb-os/` としてjarへ同梱します。frontendを変えたら、必ず `npm run build` のあと `./gradlew build` を実行してください。

## MineWeb OS frontend

MineWeb OS は `mineweb-os/src/App.tsx` にほぼ集約された single-page React app です。

### 起動URL

MCEF / browser から以下のように開きます。

```text
http://127.0.0.1:<bridge-port>/?computerId=<id>&computerName=<name>
```

開発時は:

```text
http://127.0.0.1:5173/?computerId=<id>
```

`computerId` は localStorage 名前空間に使われます。クエリに `computerId` がある場合、それを `mineweb-studio-computer-id` に保存します。

### frontend保存方式

現状の React UI は、主に browser localStorage に保存しています。

prefix:

```text
mineweb-studio-state-v1:<computerId>
```

主なキー:

- `:projects`
- `:settings`
- `:current-project`
- `:active-file`
- `:open-file-tabs`
- `:trash`
- `:browser-tabs`
- `:active-browser-tab`

重要: Java側にはHTTPブリッジ/APIとファイル保存層がありますが、現在のReact UIはまだ全面的にはJava storage APIへ接続していません。現UIの主要状態はlocalStorageです。

### OSアプリ

左のランチャー/下のタスクバーから起動します。

- Code
- Browser
- Files
- Terminal
- Settings

### Project Switcher

デスクトップ右上に常設の Project Switcher があります。

機能:

- 現在プロジェクトの選択
- `+` new project
- Browser Home から `New HTML Project` / `New React Project`
- `R` rename project
- `D` duplicate project
- `Files` でFile Managerを開く

プロジェクトを切り替えると、Code Editorの開いているタブ、active file、Terminalのcwdは新しいプロジェクトrootへリセットされます。

### Window manager

機能:

- 複数ウィンドウ
- z-index/focus
- minimize
- close
- drag move
- CSS `resize: both`
- 右上の最大化/復元ボタン `□`
- titlebar double-click で最大化/復元

最近の変更:

- 初期サイズを大きめに調整
- `max-width/max-height` を viewport 内に制限
- Minecraft/MCEF内で小さすぎる場合は `□` を押す運用

### Code Editor

構成:

- Explorer pane
- editor tabs
- Monaco editor
- Save / Preview / Close active tab
- Copy / Paste
- status bar

機能:

- HTML/CSS/JS/JSON/Markdown等の言語判定
- Monaco theme
- font size
- tab size
- word wrap
- minimap
- auto save
- Ctrl/Cmd+S save
- toolbarのCopy/Paste
  - 選択範囲があれば選択範囲をコピー
  - 選択範囲がなければファイル全体をコピー
- Cmd/Ctrl+C / Cmd/Ctrl+V
  - Monaco command と DOM copy/paste event の両方で捕捉
  - MCEFで通常ショートカットが不安定な場合に備えた実装
- 簡易Emmet展開
- Tabキーは設定されたTab Sizeのスペースを入力

最近の変更:

- タブ内の小さい `×` に加えて、toolbarに大きい active tab close `×` を追加
- 最後のファイルタブを閉じても自動で `index.html` を復活させない
- タブがない時は空状態を表示
- status bar に `Tab <n>` を表示
- Monaco model に `tabSize/indentSize/insertSpaces` を明示反映

### Browser

構成:

- project pill
- `+` new tab
- large `×` close active tab
- tab strip
- navigation toolbar
- internal viewport

対応URL:

- `mineweb://home`
- `mineweb://project/<projectId>/<filePath>`
- `mineweb://blocked`
- 外部URLは Settings の `External Websites` が有効な時のみ iframe 表示

最近の変更:

- `onClick={createTab}` が MouseEvent をURL扱いして `e.startsWith is not a function` を出していた問題を修正
- URL guard を追加
- tab close を button 構造へ分離
- large active tab close `×` を追加
- 最後の1枚も本当に閉じる仕様へ変更
- タブ0枚時は「タブがありません」表示

注意:

- MCEF上で小さい `×` が押しにくい場合があるため、Browserでは `+` 横の大きい `×` を使うのが推奨
- ウィンドウが重なっている場合は、まずBrowserウィンドウをクリックして前面化する

### Files

機能:

- project一覧
- project作成/複製/削除
- project切り替え
- project rename
- file/folder作成
- rename
- duplicate
- move
- delete to trash
- restore trash

### Terminal

機能:

- command input
- Enter実行
- MCEF key eventが不安定な場合の `Run` button
- Terminal出力の `Copy`
- clipboardから入力欄へ追記する `Paste`
- 入力欄に現在地を含むpromptを表示
- `help` 等の簡易コマンド
- home directory
  - `cd ~` / `home` でプロジェクト一覧のhomeへ移動
  - プロジェクトrootで `cd ..` / `cd ../` するとhomeへ移動
  - homeで `ls` するとプロジェクト一覧を表示
  - homeで `cd <project-name>` するとそのプロジェクトへ入る
- React project作成
  - `create-react <name>`
  - `new-react <name>`
  - `new-project <name> react`
  - Vite + React の `package.json`, `vite.config.js`, `src/main.jsx`, `src/App.jsx`, `src/style.css` を生成
- `init-npm` で `package.json` を作成
- Settings の `Advanced Terminal` がONの場合、Minecraft側Bridge経由で `node/npm/npx/pnpm/yarn` を実行
- `npm run dev` / `npm start` / `pnpm run dev` / `yarn dev` は長時間プロセスとして起動し、開発サーバーURLを返す
- `runtime-status` で起動中プロセスのログ/URL確認
- `runtime-stop` で起動中プロセス停止

### Settings

設定項目:

- computer permission
- trusted players
- theme
- editor font size
- editor tab size
- word wrap
- minimap
- auto save
- browser external websites / JS / popups / downloads
- max browser tabs
- max file/project size
- delete data on break
- server sync
- allow public edit

注意:

- React UI側の設定はlocalStorage保存
- Java側の `ComputerRepository.ComputerSettings` と完全同期していない

## Minecraft mod

### 登録ブロック/アイテム

namespace: `mineweb_studio`

IDs:

- `mineweb_studio:mineweb_pc`
- `mineweb_studio:mineweb_monitor`
- `mineweb_studio:mineweb_keyboard`
- `mineweb_studio:mineweb_mouse`

creative tab:

- Functional Blocks
- Search

重要:

- Minecraft 1.21.4 では `assets/<namespace>/items/*.json` が必要
- `models/item/*.json` だけでは inventory icon が紫黒missing textureになる
- 現在は `assets/mineweb_studio/items/*.json` を追加済み

### PC block

class:

- `MineWebPcBlock`
- `MineWebPcBlockEntity`

挙動:

- horizontal facing
- right-click:
  - 初回なら `computerId/owner/defaultProjectId` を初期化
  - permission check
  - client側で MineWeb OS screen を開く
- sneak right-click:
  - monitor link用にこのPCを選択

保存NBT:

- `computerId`
- `ownerPlayerUuid`
- `computerName`
- `createdAt`
- `lastOpenedAt`
- `permissionMode`
- `defaultProjectId`
- `linkedMonitorIds`

permission:

- `PUBLIC_EDIT` は全員編集可
- `PUBLIC_VIEW_ONLY`, `TRUSTED_PLAYERS`, `OWNER_ONLY` は現状 owner のみ編集可
- Trusted players はUIにはあるが、Java側permissionには未実装

### Monitor block

class:

- `MineWebMonitorBlock`
- `MineWebMonitorBlockEntity`

挙動:

- horizontal facing
- sneak right-click:
  - 直前に選択したPCへリンク
- normal right-click:
  - linked computer id があれば MineWeb OS screen を開く
  - 未リンクならメッセージ表示

保存NBT:

- `monitorId`
- `linkedComputerId`
- `displayMode`
- `projectId`
- `entryFile`
- `isPublicView`

リンク操作:

1. PCをスニーク右クリック
2. Monitorをスニーク右クリック
3. Monitorが選択中PCにリンクされる
4. Monitorを通常右クリックするとリンク先PCのOSを開く

### Keyboard/Mouse block

現状は通常Blockです。BlockEntityや入力デバイスとしてのロジックは未実装です。

## MCEF screen

class:

- `MineWebScreen`

役割:

- MCEF initialize
- `MCEF.createBrowser(url, true)`
- browser texture を Minecraft screen に描画
- mouse/key/char/scroll events を MCEF browser に転送
- ESCで閉じる
- pauseしない

描画:

- `browser.getRenderer().getTextureID()`
- 画面全体に近い quad に貼り付け
- margin = 8
- Minecraft window scale factor を MCEF browser coordinate に反映

既知ログ:

- macOS + JCEF/MCEF環境では以下のようなログが出ることがある
  - CoreText note: system UI font fallback
  - GL cursor warning
  - `IMKCFRunLoopWakeUpReliable`
- これらは必ずしもアプリJSのクラッシュではない
- 本当にアプリが壊れた時は MCEF console の JS error を優先して見る

## Local HTTP bridge

class:

- `MineWebBridgeServer`

起動:

- loopback `127.0.0.1`
- port `0` で空きポート自動割当
- `getOsUrl(computerId, computerName)` がOS URLを返す

static:

- dev環境では親ディレクトリを遡って `mineweb-os/dist/index.html` を探す
- jar環境では classpath resource `mineweb-os/*` を返す
- 見つからない場合は "MineWeb OS build not found" HTMLを返す

API:

```text
GET    /api/health
GET    /api/computers/<computerId>/projects
POST   /api/computers/<computerId>/projects
GET    /api/projects/<projectId>/tree
GET    /api/projects/<projectId>/files?path=<path>
PUT    /api/projects/<projectId>/files
DELETE /api/projects/<projectId>/files?path=<path>
GET    /preview/<projectId>/<filePath>
POST   /api/runtime/run
POST   /api/runtime/status
POST   /api/runtime/stop
```

API payload examples:

```json
// POST /api/computers/<computerId>/projects
{ "projectName": "my-project" }

// PUT /api/projects/<projectId>/files
{ "path": "index.html", "content": "<!DOCTYPE html>..." }

// POST /api/runtime/run
{
  "projectId": "project-id",
  "projectName": "my-project",
  "commandLine": "npm run build",
  "allowRuntime": true,
  "files": [
    { "path": "package.json", "type": "file", "content": "{...}" }
  ]
}
```

注意:

- React UIは現時点ではlocalStorage中心で、bridge APIへ完全移行していない
- Claudeが次に大きく直すなら、まず frontend state を bridge API に接続する設計が必要
- Runtime APIはlocalStorage上のProject filesを一時workspaceへ同期してから実行する
- Runtime APIは `node/npm/npx/pnpm/yarn` のみ許可する
- `npm run dev` 系は空きportを割り当て、`PORT`, `VITE_PORT`, `HOST=127.0.0.1`, `BROWSER=none` を設定する
- Runtime workspaceは `<minecraft gameDir>/mineweb/runtime/<projectId>` に作成される

## Java storage

root:

```text
<minecraft gameDir>/mineweb
```

主な保存先:

```text
mineweb/
  worlds/local/computers/<computerId>/
    config.json
    projects/<projectId>/
      project.json
      files/
        index.html
        style.css
        script.js
        assets/
```

安全対策:

- `SafePathResolver` でroot外へのpath traversalを防ぐ
- project file accessもproject files root内に閉じる

## Resources/assets

Textures:

- `mineweb_pc_front.png`
- `mineweb_pc_side.png`
- `mineweb_pc_top.png`
- `mineweb_pc_bottom.png`
- `mineweb_monitor_front.png`
- `mineweb_monitor_back.png`
- `mineweb_monitor_side.png`
- `mineweb_keyboard_top.png`
- `mineweb_keyboard_side.png`
- `mineweb_mouse_top.png`
- `mineweb_mouse_side.png`

Models:

- block models: `assets/mineweb_studio/models/block/*.json`
- item models: `assets/mineweb_studio/models/item/*.json`
- item definitions for 1.21.4: `assets/mineweb_studio/items/*.json`
- blockstates: `assets/mineweb_studio/blockstates/*.json`

Localization:

- `assets/mineweb_studio/lang/en_us.json`
- `assets/mineweb_studio/lang/ja_jp.json`

Recipes:

- `data/mineweb_studio/recipe/*.json`

Loot tables:

- `data/mineweb_studio/loot_table/blocks/*.json`

## 最近直した問題

### JS error: `e.startsWith is not a function`

原因:

- Browser新規タブbuttonで `onClick={createTab}` にしていた
- React MouseEventがURL引数として渡り、`titleForUrl(url)` が `startsWith` を呼んで落ちていた

対応:

- `onClick={() => createTab()}`
- URL引数の型guard
- tab close button構造を分離

### Terminalが反応しない

対応:

- Enter key handling
- IME composition guard
- `Run` button追加

### Tab Sizeが反映されない

原因:

- Monaco editor optionだけでは既存modelへ反映されにくい

対応:

- `applyModelIndentation(model, settings.tabSize)`
- `tabSize`, `indentSize`, `insertSpaces` をmodelへ反映
- Tab key は設定値分のspaceを入力

### Inventory item missing texture

原因:

- MC 1.21.4 item definition `assets/mineweb_studio/items/*.json` が不足

対応:

- PC/Monitor/Keyboard/Mouseの item definition を追加

### Tab closeが分かりにくい

対応:

- Browserの `+` 横に large active tab close `×`
- Code Editorのtoolbarにも large active tab close `×`
- 最後の1枚を閉じても自動復活しない
- 空状態を表示

### Windowが小さい

対応:

- 初期window sizeを拡大
- app windowのmin-sizeを拡大
- max-sizeをviewport内に制限
- 最大化/復元ボタン追加
- titlebar double-click maximize/restore

### `cd ../` でパストラバーサル禁止になる

原因:

- Terminalの `cd` が `..` をディレクトリ移動として解釈する前に、汎用 `normalizePath` の安全チェックへ渡していた
- `normalizePath` はファイル操作用に `..` を禁止しているため、Terminal navigationでも同じエラーが出ていた

対応:

- Terminal専用の `resolveCdTarget` を追加
- `cd ..` / `cd ../` は安全なcwd移動として扱う
- プロジェクトrootから上へ移動した場合はhome directoryへ移動
- `ls ../` でもhome/project rootを安全に表示できるよう調整

### コピー/ペーストが使いにくい

対応:

- Code Editor toolbarに `Copy` / `Paste` を追加
- Terminal input rowに `Copy` / `Paste` を追加
- MCEFでOSショートカットが不安定な場合でも、ボタンクリック経由でClipboard APIを呼べるようにした
- Code Editorの Cmd/Ctrl+C / Cmd/Ctrl+V を Monaco command と DOM event の両方で捕捉
- Terminal inputの Cmd/Ctrl+C / Cmd/Ctrl+V を実装

### HomeからReact projectを作れない

対応:

- Browser Homeに `New React Project` を追加
- Terminal homeでも `create-react <name>` / `new-react <name>` / `new-project <name> react` を実行可能にした
- React templateは Vite + React 前提
- 作成後は新しいプロジェクトへ自動で切り替わる

## 確認済みコマンド

直近で成功:

```bash
cd mineweb-os
npm run lint
npm run build

cd ../mod
./gradlew build
```

jarに同梱されたfrontend assets例:

```text
mineweb-os/index.html
mineweb-os/assets/index-*.css
mineweb-os/assets/index-*.js
```

## 既知の注意点/未完了

1. React UIの永続化はlocalStorage中心
   - Java側bridge/storageはあるが、Reactから本格利用していない
   - 次の大改修では「source of truth」をlocalStorageからbridge APIへ移す必要がある

2. Permission実装は簡易
   - Trusted players UIはある
   - Java側 `canEdit` は実質 owner or public edit のみ

3. Monitorの表示モードは基本リンク先OSを開くのみ
   - `displayMode`, `projectId`, `entryFile` はNBTにあるが、独立した常時プレビュー表示には未発展

4. Keyboard/Mouseは見た目ブロックのみ
   - 入力デバイスとしてPCに接続するロジックは未実装

5. MCEF/macOSのログはノイズが多い
   - CoreText/JCEF/GL cursor warningは頻出
   - UI不具合調査時はまず browser console JS error を確認

6. MCEF内クリックは重なり順に注意
   - ウィンドウが重なっている場合、先に対象ウィンドウを前面化する
   - 小さい `×` より large active tab close `×` を使う方が安定

7. frontend bundleが大きい
   - Monaco workersを含むためVite buildでchunk size warningが出る
   - 現状は許容

8. npm RuntimeはローカルPC上でコード実行する
   - Settingsの `Advanced Terminal` をONにした場合のみfrontendから呼ぶ
   - backend endpoint自体はloopback HTTP上にあるため、今後は権限/セッション検証を強化した方がよい
   - `npm install` で作られる `node_modules` はRuntime workspace側に残る

## Claudeに依頼するなら最初に見るべきファイル

優先順:

1. `mineweb-os/src/App.tsx`
2. `mineweb-os/src/App.css`
3. `mod/src/main/java/com/ryogo/mineweb/client/gui/MineWebScreen.java`
4. `mod/src/main/java/com/ryogo/mineweb/bridge/MineWebBridgeServer.java`
5. `mod/src/main/java/com/ryogo/mineweb/block/MineWebPcBlock.java`
6. `mod/src/main/java/com/ryogo/mineweb/block/MineWebMonitorBlock.java`
7. `mod/src/main/java/com/ryogo/mineweb/storage/*`
8. `mod/build.gradle`

## 次にやるならおすすめ

1. React UIをbridge APIへ接続
   - projects/files/settingsをJava storageへ保存
   - localStorageはUI preference/cache程度に縮小

2. Window state/settingsのUX改善
   - reset layout
   - default window size settings
   - Minecraft/MCEF用の大きめ操作モード

3. Permissionの実装拡張
   - trusted players parse/check
   - public view/edit distinction
   - server-side enforcement in bridge API

4. Monitor機能の強化
   - PC OSを開くだけでなく、linked project preview mode
   - monitor block faceへの簡易レンダリングは別途大きい実装

5. Keyboard/Mouse連携
   - PC近傍/リンク状態の入力デバイスとして意味を持たせる

6. Frontend分割
   - `App.tsx` が巨大なので、Window manager / Code / Browser / Files / Settings を分割
   - ただし挙動が安定してから行うこと
