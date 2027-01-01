# 世界の白地図アプリ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 海岸線だけの世界地図に、子どもが国境線を描き、国名を書き込める Web アプリを作る。

**Architecture:** 状態（線と国名）は不変データとして持ち、`History` がもどす・やり直すを管理する。計算は DOM に依存しないモジュールに分け、`app.ts` が入力・描画・保存をつなぐ。地図は開発時に投影済みの SVG パスへ変換して同梱する。

**Tech Stack:** TypeScript, Vite（単一 HTML 出力）, Vitest, Playwright, d3-geo / topojson-client / world-atlas（開発時のみ）

**Spec:** `docs/superpowers/specs/2026-12-29-hakuchizu-app-design.md`

## Global Constraints

- 実行時の外部通信はしない。成果物は `dist/index.html` 1ファイルで、直接開いても動く。
- 3年生までの漢字はそのまま、4年生以上の漢字はふりがな付き、小学校で習わない漢字はひらがな。
- ボタンは 48px 以上。国名は 40 文字まで、10 文字ごとに改行。履歴は 50 回。
- 地図の座標系：ミラー図法、幅 2000、左右の端は西経30度。線・国名はこの座標で保存する。
- 国境データは同梱しない。

## Review Focus

- ペンで描いている途中に手のひらが触れる → 線は取り消されず、描き続けられる（Task 4）
- 日本語変換を確定する Enter → 入力欄が閉じない（ブラウザ標準のフォーム送信に任せる。Task 4）
- 同じ地図を2つのタブで開く → 後のタブが前のタブの内容を古い状態で上書きしない（Task 4）
- 壊れた保存データを退避できない → 元のデータを上書きしない（Task 2）
- 絵文字や旗など、内部で複数文字になる文字 → 見た目の1文字として数え、途中で切らない（Task 2）

---

### Task 1: 土台と地図データ

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `scripts/build-map.mjs`, `src/map-data.json`（生成物・コミットする）; Test `tests/map-data.test.ts`

**Interfaces:** Produces `map-data.json`: `{ width: 2000, height: number, land: string[], regions: Record<'world'|'asia'|'europe'|'africa'|'northAmerica'|'southAmerica'|'oceania', [x0,y0,x1,y1]> }`

- [x] テスト：幅 2000、全地域が地図の範囲内、`land` が 1000 個以上
- [x] `build-map.mjs` を書いて `npm run build:map` で生成し、テストを通す
- [x] Commit

### Task 2: 計算と保存のモジュール

**Files:** Create `src/{model,history,geometry,viewport,text,storage}.ts`; Test `tests/` に同名の `.test.ts`

**Interfaces:** Produces
- `model`: `Point = readonly [number, number]`, `Stroke {id, points}`, `Label {id,x,y,text}`, `Doc {strokes, labels}`, `EMPTY`, `newId()`
- `history`: `class History(doc, limit=50)`: `present`, `commit(doc)`, `undo()`, `redo()`, `canUndo`, `canRedo`
- `geometry`: `smooth(points, unit): Point[]`（`unit` は画面 1px の地図上の長さ）, `erase(strokes, from, to, radius): Stroke[]`（変化がなければ同じ配列を返す）, `pathLength`
- `viewport`: `View {cx, cy, scale}`, `toMap`, `toScreen`, `clampView`, `zoomAt`, `panBy`, `fitBox`
- `text`: `cleanName(s)`, `countChars(s)`, `wrapName(s): string[]`, `MAX_NAME = 40`
- `storage`: `load(store): {doc, status: 'ok'|'empty'|'recovered'|'locked'}`, `save(store, doc): boolean`, `STORAGE_KEY`

- [x] テスト：51 回コミットすると 50 回だけ戻る／やり直し中にコミットするとやり直しは消える
- [x] テスト：なめらか化で端点は動かず、ジグザグの揺れ幅が減る／消しゴムは線の中央だけを切って2本に分け、届かない線は同じ参照のまま／速く動かしても通り道が全部消える
- [x] テスト：`toMap` と `toScreen` が逆変換／ズームで指の下の地点が動かない／画面外に行ききらない
- [x] テスト：40 文字は 10×4 行、旗の絵文字は1文字扱い、空白だけは空
- [x] テスト：保存→読み込みで一致／壊れたデータは別名へ退避して `recovered`／退避できなければ `locked` で元データは残る／容量超過で `false`
- [x] 失敗を確認 → 実装 → 成功を確認 → Commit

### Task 3: 画面

**Files:** Create `index.html`, `src/style.css`, `src/renderer.ts`

**Interfaces:** Produces `class Renderer(svg)`: `setView(view, size)`, `setDoc(doc)`, `setLive(points|null)`, `setEraser(screenPoint|null)`, `labelAt(target): string|null`

- [x] 設計書の画面図どおりにボタンを並べ、国名入力と全消し確認は `<dialog>` で作る
- [x] 印刷時は地図だけを A4 横1枚に収める

### Task 4: 操作の接続と通しテスト

**Files:** Create `src/gestures.ts`, `src/app.ts`, `playwright.config.ts`, `e2e/app.spec.ts`; Modify `README.md`

**Interfaces:** `gestures`: `attachGestures(svg, { start, move, end, cancel, pinch })`。1本指（またはペン・マウス）の操作と2本指操作を区別して通知する。

- [x] e2e：線を引く→名前を書く→開き直しても残る
- [x] e2e：消しゴムで線が分かれ、名前は残る／名前の修正・移動・削除／41 文字は登録できない
- [x] e2e：元にもどす・やり直す、全部消す→やめる、全部消す→元にもどす
- [x] e2e：2本指で拡大し、描きかけの線は残らない／ペン中の手のひらで線が消えない
- [x] e2e：別タブの変更が反映される／保存できないときの表示／壊れたデータの表示
- [x] e2e：印刷が1ページ、ボタンが出ない／ボタン 48px 以上／ふりがなの基準
- [x] 実装 → 全テスト成功 → 画面を目で確認 → README → Commit
