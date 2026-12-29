# 世界の白地図

小学4〜6年生の社会科の学習用アプリです。海岸線だけの世界地図に、自分で国境線を引き、国の名前を書きこめます。

## 使い方

`npm run build` で作られる `dist/index.html` を、ブラウザで開きます。この1ファイルだけで動き、インターネットにはつながりません。校内のサーバーなどに置いて使うこともできます。

- かいた内容は、使っているブラウザに自動で保存されます（1つのブラウザにつき地図1枚）。
- 対象は iPad の Safari、Chromebook の Chrome、Windows の Edge と Chrome の現行版です。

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

設計は [docs/superpowers/specs](docs/superpowers/specs/2026-12-29-hakuchizu-app-design.md) にあります。

## 地図データ

[Natural Earth](https://www.naturalearthdata.com/)（パブリックドメイン）の海岸線を、[world-atlas](https://github.com/topojson/world-atlas) 経由で使っています。国境のデータは含みません。
