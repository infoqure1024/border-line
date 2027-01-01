import { expect, test } from 'vitest';
import { clampView, fitBox, MAX_SCALE, panBy, printArea, toMap, toScreen, zoomAt } from '../src/viewport';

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

test('世界全体の印刷では、画面の左右の余白を含めない', () => {
  const wide = { width: 1600, height: 600 };
  const area = printArea(fitBox([0, 0, 2000, 1200], wide, map), wide, map, 1.4);
  expect(area).toEqual({ x: 0, y: 0, width: 2000, height: 1200 });
});

test('拡大中の印刷では、見えている範囲を含めたまま用紙の形まで広げる', () => {
  for (const screen of [{ width: 1600, height: 600 }, { width: 600, height: 1000 }]) {
    const view = clampView({ cx: 1800, cy: 300, scale: 4 }, screen, map);
    const [x0, y0] = toMap(view, screen, [0, 0]);
    const [x1, y1] = toMap(view, screen, [screen.width, screen.height]);
    const area = printArea(view, screen, map, 1.4);
    expect(area.width / area.height).toBeCloseTo(1.4);
    expect(area.x).toBeLessThanOrEqual(x0 + 1e-6);
    expect(area.y).toBeLessThanOrEqual(y0 + 1e-6);
    expect(area.x + area.width).toBeGreaterThanOrEqual(x1 - 1e-6);
    expect(area.y + area.height).toBeGreaterThanOrEqual(y1 - 1e-6);
    expect(area.x).toBeGreaterThanOrEqual(0);
    expect(area.x + area.width).toBeLessThanOrEqual(2000);
  }
});
