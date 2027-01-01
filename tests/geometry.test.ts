import { expect, test } from 'vitest';
import { erase, exitPoint, pathLength, smooth } from '../src/geometry';
import type { Point, Stroke } from '../src/model';

test('なめらか化しても両端は動かない', () => {
  const points: Point[] = [[0, 0], [10, 3], [20, -3], [30, 3], [40, 0]];
  const result = smooth(points, 1);
  expect(result[0]).toEqual([0, 0]);
  expect(result.at(-1)).toEqual([40, 0]);
});

test('細かい手ぶれを小さくする', () => {
  const points: Point[] = Array.from({ length: 101 }, (_, i) => [i * 2, i % 2 ? 2 : -2]);
  const middle = smooth(points, 1).slice(1, -1).filter(([x]) => x > 20 && x < 180);
  for (const [, y] of middle) expect(Math.abs(y)).toBeLessThan(0.7);
});

test('大きな曲がり角の形は残る', () => {
  const points: Point[] = [];
  for (let i = 0; i <= 50; i++) points.push([i * 2, 0]);
  for (let i = 1; i <= 50; i++) points.push([100, i * 2]);
  const nearest = Math.min(...smooth(points, 1).map(([x, y]) => Math.hypot(x - 100, y)));
  expect(nearest).toBeLessThan(6);
});

test('同じ場所の点だけでも壊れない', () => {
  expect(smooth([[5, 5], [5, 5]], 1)).toEqual([[5, 5], [5, 5]]);
  expect(smooth([[5, 5]], 1)).toEqual([[5, 5]]);
});

const line = (id: string, y: number): Stroke => ({ id, points: [[0, y], [100, y]] });

test('消しゴムは触れた部分だけを消し、線を2本に分ける', () => {
  const far = line('far', 50);
  const result = erase([line('near', 0), far], [50, 0], [50, 0], 10);
  expect(result).toHaveLength(3);
  expect(result[0]!.points).toEqual([[0, 0], [40, 0]]);
  expect(result[1]!.points).toEqual([[60, 0], [100, 0]]);
  expect(result[2]).toBe(far);
  expect(new Set(result.map((s) => s.id)).size).toBe(3);
});

test('何も消えなければ同じ配列を返す', () => {
  const strokes = [line('a', 0)];
  expect(erase(strokes, [50, 30], [60, 30], 10)).toBe(strokes);
});

test('速く動かしても通り道がすべて消える', () => {
  const vertical: Stroke[] = [10, 33, 57, 90].map((x) => ({
    id: String(x),
    points: [[x, -5], [x, 5]],
  }));
  expect(erase(vertical, [0, 0], [100, 0], 10)).toEqual([]);
});

test('線の端をなぞると短くなる', () => {
  const result = erase([line('a', 0)], [0, 0], [0, 0], 10);
  expect(result.map((s) => s.points)).toEqual([[[10, 0], [100, 0]]]);
});

test('線の長さ', () => {
  expect(pathLength([[0, 0], [3, 4], [3, 10]])).toBe(11);
});

test('一度消した場所をもう一度こすっても、何も変わらない', () => {
  for (let i = 0; i < 200; i++) {
    const at: Point = [50 + i * 0.0137, (i % 7) * 0.31];
    const slope: Stroke = { id: 'a', points: [[0, 0.123], [100, (i % 5) * 1.77]] };
    const radius = 0.5 + (i % 11) * 1.3;
    const once = erase([slope], at, at, radius);
    expect(erase(once, at, at, radius)).toBe(once);
  }
});

test('地図から出る線は、端の位置で止まる', () => {
  expect(exitPoint([90, 50], [110, 70], 100, 80)).toEqual([100, 60]);
  expect(exitPoint([10, 10], [-10, -30], 100, 80)).toEqual([5, 0]);
});

test('色つきの線を消しゴムで切っても、残った線の色は変わらない', () => {
  const result = erase([{ ...line('a', 0), color: '#1f4fd1' }], [50, 0], [50, 0], 10);
  expect(result.map((s) => s.color)).toEqual(['#1f4fd1', '#1f4fd1']);
});
