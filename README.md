# 世界の白地図

小学4〜6年生の社会科の学習用アプリです。海岸線だけの世界地図に、自分で国境線を引き、国の名前を書きこめます。

## 使い方

`npm run build` で作られる `dist/index.html` を、ブラウザで開きます。この1ファイルだけで動き、インターネットにはつながりません。校内のサーバーなどに置いて使うこともできます。

GitHub Pages を有効にすると、`main` が更新されるたびに自動で公開されます（`.github/workflows/pages.yml`）。公開したページは、URL を知っている人なら誰でも開けます。かいた地図は使っている人のブラウザにだけ保存され、ほかの人には見えません。

- かいた内容は、使っているブラウザに自動で保存されます。「保存・開く」を使うと、名前を付けて何枚でも保存し、後から開けます（ブラウザの空きがある限り）。
- **残しておきたい地図は印刷してください。** ブラウザの履歴やデータを消すと、地図も消えます。iPad の Safari は、アプリを開かずに Safari を7日ほど使うと、保存した地図を自動で消すことがあります。授業の間が空くときは特に注意してください。
- スマートフォンの縦向き・横向きでも使えます。
- 対象は iPad と iPhone の Safari、Android の Chrome、Chromebook の Chrome、Windows の Edge と Chrome の現行版です。

## 開発

Node.js 22 以上が必要です。

| コマンド | 内容 |
|---|---|
| `npm install` | 準備 |
| `npm run dev` | 開発用に起動 |
| `npm test` | 計算と保存のテスト |
| `npm run e2e` | ブラウザでの通しテスト（初回は `npx playwright install chromium` が必要） |
| `npm run build` | `dist/index.html` を作成 |
| `npm run build:map` | 地図データ `src/map-data.json` を作り直す |

保存データは localStorage の `border-line` に、設定は `border-line-settings` に、名前を付けて保存した地図は `border-line-saved-<番号>` にあります。壊れて読めないデータや、別のタブの地図を上書きするときの元の地図は、`border-line-backup-<時刻>` に残ります。

設計は [docs/superpowers/specs](docs/superpowers/specs/2026-12-29-hakuchizu-app-design.md) にあります。

## 地図データ

[Natural Earth](https://www.naturalearthdata.com/)（パブリックドメイン）の海岸線を、[world-atlas](https://github.com/topojson/world-atlas) 経由で使っています。国境のデータは含みません。
