# Airplay Canvas

Shairport Syncが出力するAirPlayメタデータを監視して、アーティスト名や楽曲名をスクリーンに表示する

## プロジェクト概要

このプロジェクトは、[Shairport Sync](https://github.com/mikebrady/shairport-sync)が標準出力に出力するAirPlayメタデータをリアルタイムで解析し、楽曲情報（アーティスト名、楽曲名）をフレームバッファー経由でスクリーンに表示するためのプログラムです。

### 主な機能

- **リアルタイムメタデータ解析**: Shairport SyncのXML形式メタデータを解析
- **インテリジェントな待ち合わせ**: アーティスト名と楽曲名の両方が揃うまで最大3秒待機
- **Canvas描画**: Node.js Canvasを使用した高品質な文字描画
- **複数スクリーン対応**: フレームバッファー
- **TypeScript**: 型安全な開発環境

## 前提条件

- Node.js (v16以上推奨)
- npm
- Shairport Sync (メタデータ出力設定済み)
- Linux環境
- システム依存ライブラリ（Cairo, Pango等）

### システム依存関係のインストール

#### Ubuntu/Debian
```bash
sudo apt-get install build-essential libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev
```

#### 試験用: macOS (Homebrew)
```bash
brew install pkg-config cairo pango libpng jpeg giflib librsvg pixman
```

## インストール

```bash
git clone https://github.com/minoruta/airplay-canvas.git
cd airplay-canvas
npm install
```

## 使用方法

### 基本的な使用方法

```bash
# Shairport Syncからのメタデータをパイプで渡す
npm start
```

### cron設定例

起動時の画面クリアと、楽曲情報の表示を別々に登録します。

```crontab
@reboot sleep 10 && /home/player/.nvm/versions/node/v22.17.1/bin/node /home/player/airplay-canvas/scripts/clear-screen.cjs >> /home/player/airplay-canvas-clear.log 2>&1
@reboot sleep 10 && cd /home/player/airplay-canvas && /home/player/.nvm/versions/node/v22.17.1/bin/node dist/index.js < /tmp/shairport-sync-metadata >> /home/player/airplay-canvas.log 2>&1
```

クリア専用コマンドはメタデータパイプを使用しないため、AirPlayの再生前でも画面をクリアできます。表示アプリは従来どおり `<` でメタデータを読み取ります。パスやNode.jsのバージョンは実機の配置に合わせてください。コードの更新だけでは既存のcrontabは変わらないため、`crontab -e` で設定してください。

### 開発モード

```bash
# サンプルデータでテスト実行
npm run dev
```

## 設定オプション

### 環境変数

- `FB_DEVICE`: フレームバッファのデバイス名 (デフォルト: '/dev/fb1')
  - `FB_DEVICE=''` と指定した時は、フレームバッファではなくファイルに出力します。
- `IDLE_CLEAR_SECONDS`: 停止・一時停止後に画面を消すまでの秒数（デフォルト: 30、正の数）
- `SCREEN_WIDTH`: スクリーン幅（デフォルト: 320）
- `SCREEN_HEIGHT`: スクリーン高さ（デフォルト: 240）

## 技術仕様

### データフロー

1. **メタデータ受信**: Shairport SyncからXML形式のメタデータを受信
2. **解析**: `src/metadata.ts`で曲情報と再生状態をパース
3. **フィルタリング**: アーティスト名(`artist`)と楽曲名(`title`)のみを抽出
4. **待ち合わせ**: 両方の情報が揃うまで最大3秒待機
5. **描画**: Canvasライブラリで文字を描画
6. **出力**: 指定されたフレームバッファに出力

### 使用ライブラリ

- **[metadata.ts](src/metadata.ts)**: parse-shairportを基に、再生状態通知への対応を追加したメタデータ解析
- **[canvas](https://www.npmjs.com/package/canvas)**: Node.js Canvas API
- **[RxJS](https://rxjs.dev/)**: リアクティブプログラミング
- **TypeScript**: 型安全な開発

## 開発

### スクリプト

- `npm run build` - TypeScriptをJavaScriptにコンパイル
- `npm run start` - コンパイル済みのJavaScriptを実行
- `npm run dev` - サンプルデータでTypeScript直接実行
- `npm run clean` - distディレクトリを削除

## トラブルシューティング

### Canvas関連エラー

macOSでnode-canvasのインストールに失敗する場合：

```bash
export PKG_CONFIG_PATH="/opt/homebrew/lib/pkgconfig:$PKG_CONFIG_PATH"
npm install canvas
```

### 古いNodeバージョンへの対応

Volumio OS等のNodeバージョンが低い(14)時は、node-canvasのバージョンを落として見てください。
```sh
% npm i canvas@2.10.1    
```

## 関連プロジェクト

- [Shairport Sync](https://github.com/mikebrady/shairport-sync) - AirPlayオーディオプレーヤー
- [shairport-sync-metadata-reader](https://github.com/mikebrady/shairport-sync-metadata-reader)
- [parse-shairport](https://github.com/minoruta/parse-shairport) - Shairport Syncメタデータ解析ライブラリ

## 画面のクリア

- アプリ起動時、画面デバイスを開いた直後に黒画面を書き込みます。
- 再生終了・一時停止・フラッシュ通知を受信すると、既定で30秒後に画面をクリアします。
- 待機中に再生開始・再開通知が来ればクリアを取り消します。曲情報の更新がないだけでは、再生中の画面は消しません。
- 一時停止後、同じ曲の情報が再送されずに再開しても、保持していた曲情報を再表示します。
- 判定にはShairport Syncの `pbeg` / `pend` / `paus` / `pfls` / `pres` / `prsm` / `pffr` 通知を使用します。停止通知が届かない場合は無再生を判定できません。

待ち時間の変更例（10秒）:

```sh
IDLE_CLEAR_SECONDS=10 npm start
```

画像ファイルへの出力モードでは、クリア時に黒画面を `blank.png` として保存します。以前出力した曲ごとのPNGファイルは残ります。

動作テスト（Node.js 22.13以上）:

```sh
npm test
```

## 単独で画面をクリアする

```sh
node scripts/clear-screen.cjs
# デバイスを指定する場合
node scripts/clear-screen.cjs /dev/fb1
# npmからも実行可能
npm run clear-screen
```

既定の出力先は `FB_DEVICE` または `/dev/fb1` です。Linuxのsysfsから実際の行幅と仮想画面サイズを取得し、フレームバッファへゼロを書き込みます。Canvas・フォント・メタデータパイプ・ビルドは不要です。デバイスへの書き込み権限が必要です。エラー時は標準エラーへ理由を出して終了コード1を返します。

上のcron例では、このコマンドを表示アプリとは独立した起動タスクとして実行します。ログインコンソールなどが後から同じ画面へ書き込む場合、その表示は別途抑制する必要があります。
