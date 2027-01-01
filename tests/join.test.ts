import { expect, test } from 'vitest';
import { join } from '../src/join';
import { pathLength } from '../src/geometry';
import type { Point, Stroke } from '../src/model';

const size = { width: 1000, height: 1000 };
const line = (id: string, points: Point[], color?: string): Stroke => ({ id, points, ...(color && { color }) });
const join1 = (strokes: readonly Stroke[], added: Stroke) => join(strokes, added, 1, size);

/** 線の曲がり角のうち、一番急なもの（度） */
function sharpest(points: readonly Point[]) {
  let max = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!];
    const turn = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    max = Math.max(max, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))));
  }
  return (max * 180) / Math.PI;
}

const old = line('old', [[100, 100], [200, 100]]);

test.each<[string, Point[]]>([
  ['すき間がある', [[212, 100], [300, 100]]],
  ['横にずれている', [[204, 110], [300, 110]]],
  ['重なっている', [[186, 104], [300, 104]]],
  ['角度がついている', [[200, 100], [270, 170]]],
])('線のはしから引いた線（%s）は、なめらかな1本になる', (_, points) => {
  const result = join1([old], line('new', points));
  expect(result).toHaveLength(1);
  const joined = result[0]!.points;
  expect(joined[0]).toEqual([100, 100]);
  expect(joined.at(-1)).toEqual(points.at(-1));
  expect(sharpest(joined)).toBeLessThan(30);
});

test('つなぎ目から離れた部分の形は変えない', () => {
  const zigzag: Point[] = [[100, 100], [110, 140], [120, 100], [200, 100]];
  const joined = join1([line('old', zigzag)], line('new', [[205, 103], [290, 103], [300, 150]]))[0]!.points;
  expect(joined.slice(0, 3)).toEqual(zigzag.slice(0, 3));
  expect(joined.slice(-2)).toEqual([[290, 103], [300, 150]]);
});

test.each<[string, Point[], Point[]]>([
  ['始まりから前へ', [[90, 100], [20, 100]], [[200, 100], [20, 100]]],
  ['外から始まりへ', [[20, 100], [90, 100]], [[20, 100], [200, 100]]],
  ['外から終わりへ', [[300, 100], [210, 100]], [[300, 100], [100, 100]]],
])('どちら向きに引いてもつながる（%s）', (_, points, ends) => {
  const result = join1([old], line('new', points));
  expect(result).toHaveLength(1);
  expect([result[0]!.points[0], result[0]!.points.at(-1)]).toEqual(ends);
});

test('2本の線の間を引くと、3本が1本になる。ほかの線はそのまま', () => {
  const right = line('right', [[300, 100], [400, 100]]);
  const far = line('far', [[100, 500], [400, 500]]);
  const result = join1([old, far, right], line('new', [[205, 102], [295, 102]]));
  expect(result).toHaveLength(2);
  expect(result[0]).toBe(far);
  expect(pathLength(result[1]!.points)).toBeGreaterThan(299);
});

test('囲むように引くと輪になり、その後はつながらない', () => {
  const half = line('half', [[200, 200], [150, 200], [150, 300], [200, 300]]);
  const ring = join1([half], line('new', [[204, 300], [260, 300], [260, 200], [206, 200]]));
  expect(ring).toHaveLength(1);
  const points = ring[0]!.points;
  expect(points[0]).toEqual(points.at(-1));
  const next = line('next', [points[0]!, [points[0]![0], 100]]);
  expect(join1(ring, next)).toEqual([...ring, next]);
});

test.each<[string, Stroke]>([
  ['離れている', line('new', [[220, 100], [300, 100]])],
  ['線の途中から枝分かれする', line('new', [[150, 102], [150, 200]])],
  ['色がちがう', line('new', [[202, 100], [300, 100]], '#1f4fd1')],
  ['鋭く折り返す', line('new', [[200, 100], [110, 130]])],
])('%s線はつなげない', (_, added) => {
  expect(join1([old], added)).toEqual([old, added]);
});

test('色の情報がない前の版の線は、赤い線とつながり、色が残る', () => {
  const result = join1([old], line('new', [[202, 100], [300, 100]], '#c8102e'));
  expect(result.map((s) => s.color)).toEqual(['#c8102e']);
});

test('地図の端で終わった線とはつなげない', () => {
  const edge = line('edge', [[900, 100], [1000, 100]]);
  const added = line('new', [[998, 104], [900, 200]]);
  expect(join1([edge], added)).toEqual([edge, added]);
});

test('とても短い線でも、壊れた値にならない', () => {
  const result = join1([line('old', [[10, 10], [11, 10]])], line('new', [[11, 10], [14, 10]]));
  for (const { points } of result) {
    expect(points.length).toBeGreaterThan(1);
    expect(points.flat().every(Number.isFinite)).toBe(true);
  }
});

test('近さは、画面の上での大きさで決まる', () => {
  const added = line('new', [[212, 100], [300, 100]]);
  expect(join([old], added, 0.5, size)).toHaveLength(2);
  expect(join([old], added, 1, size)).toHaveLength(1);
});
