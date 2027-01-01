import { expect, test } from 'vitest';
import { clampView, fitBox, MAX_SCALE, panBy, toMap, toScreen, zoomAt } from '../src/viewport';

const size = { width: 1000, height: 600 };
const map = { width: 2000, height: 1200 };

test('画面と地図の座標は互いに変換できる', () => {
  const view = { cx: 700, cy: 400, scale: 3 };
  const [x, y] = toScreen(view, size, toMap(view, size, [123, 456]));
  expect(x).toBeCloseTo(123);
  expect(y).toBeCloseTo(456);
});

test('拡大しても指の下の場所は動かない', () => {
  const view = { cx: 1000, cy: 600, scale: 1 };
  const before = toMap(view, size, [300, 200]);
  const after = toMap(zoomAt(view, size, map, [300, 200], 2), size, [300, 200]);
  expect(after[0]).toBeCloseTo(before[0]);
  expect(after[1]).toBeCloseTo(before[1]);
});

test('地図は画面の外へ行ききらない', () => {
  const view = panBy({ cx: 1000, cy: 600, scale: 1 }, size, map, [99999, -99999]);
  expect(toMap(view, size, [0, 0])[0]).toBeCloseTo(0);
  expect(toMap(view, size, [1000, 600])[1]).toBeCloseTo(1200);
});

test('世界全体より縮小できず、上限より拡大できない', () => {
  const view = { cx: 1000, cy: 600, scale: 1 };
  expect(zoomAt(view, size, map, [0, 0], 0.001).scale).toBe(0.5);
  expect(zoomAt(view, size, map, [0, 0], 9999).scale).toBe(MAX_SCALE);
});

test('余白ができる向きは中央にそろえる', () => {
  const view = clampView({ cx: 0, cy: 0, scale: 0.01 }, { width: 2000, height: 600 }, map);
  expect(view).toEqual({ cx: 1000, cy: 600, scale: 0.5 });
});

test('地域がまるごと画面に入る', () => {
  const view = fitBox([800, 300, 1000, 700], size, map);
  const [x0, y0] = toMap(view, size, [0, 0]);
  const [x1, y1] = toMap(view, size, [size.width, size.height]);
  expect(x0).toBeLessThanOrEqual(800);
  expect(y0).toBeLessThanOrEqual(300);
  expect(x1).toBeGreaterThanOrEqual(1000);
  expect(y1).toBeGreaterThanOrEqual(700);
});
