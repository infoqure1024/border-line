import { newId, type Point, type Stroke } from './model';

export const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const lerp = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

export function pathLength(points: readonly Point[]) {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1]!, points[i]!);
  return total;
}

/** 線に沿って等しい間隔で点を置き直す。両端は必ず残す */
function resample(points: readonly Point[], step: number): Point[] {
  const result: Point[] = [points[0]!];
  let untilNext = step;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const length = distance(a, b);
    let at = untilNext;
    for (; at < length; at += step) result.push(lerp(a, b, at / length));
    untilNext = at - length;
  }
  result.push(points.at(-1)!);
  return result;
}

/** 前後の点と平均する。端に近いほど範囲を狭め、両端は動かさない */
function average(points: readonly Point[], reach: number): Point[] {
  return points.map((_, i) => {
    const r = Math.min(reach, i, points.length - 1 - i);
    let x = 0;
    let y = 0;
    for (let j = i - r; j <= i + r; j++) {
      x += points[j]![0];
      y += points[j]![1];
    }
    return [x / (2 * r + 1), y / (2 * r + 1)];
  });
}

function distanceToSegment(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared
    ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared))
    : 0;
  return distance(p, lerp(a, b, t));
}

/** 形を保ったまま点を減らす（Ramer–Douglas–Peucker） */
export function simplify(points: readonly Point[], tolerance: number): Point[] {
  const keep = new Set([0, points.length - 1]);
  const ranges: [number, number][] = [[0, points.length - 1]];
  while (ranges.length) {
    const [first, last] = ranges.pop()!;
    let farthest = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment(points[i]!, points[first]!, points[last]!);
      if (d > farthest) {
        farthest = d;
        index = i;
      }
    }
    if (farthest > tolerance) {
      keep.add(index);
      ranges.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}

/** 地図の中の点 from から外の点 to へ進むとき、地図の端と交わる位置 */
export function exitPoint(from: Point, to: Point, width: number, height: number): Point {
  let t = 1;
  [width, height].forEach((max, axis) => {
    const a = from[axis]!;
    const b = to[axis]!;
    if (b < 0) t = Math.min(t, a / (a - b));
    if (b > max) t = Math.min(t, (max - a) / (b - a));
  });
  return lerp(from, to, t);
}

/** 手ぶれを取る。unit は画面の 1px が地図上でどれだけの長さか */
export function smooth(points: readonly Point[], unit: number): Point[] {
  if (points.length < 2) return [...points];
  const even = resample(points, 2 * unit);
  return simplify(average(average(even, 3), 3), 0.25 * unit);
}

/** 点 p が、消しゴムの通り道（a から b、半径 radius）から外へどれだけ離れているか */
const outside = (p: Point, a: Point, b: Point, radius: number) =>
  distanceToSegment(p, a, b) - radius;

/** 線分のうち消しゴムの内側に入る範囲。通り道は凸なので、範囲は多くて1つ */
function erasedRange(p: Point, q: Point, a: Point, b: Point, radius: number) {
  const f = (t: number) => outside(lerp(p, q, t), a, b, radius);
  // f は凸関数なので、三分探索で一番深い所を見つけ、その両側で境目を二分探索する
  let low = 0;
  let high = 1;
  for (let i = 0; i < 60; i++) {
    const third = (high - low) / 3;
    if (f(low + third) <= f(high - third)) high -= third;
    else low += third;
  }
  const deepest = (low + high) / 2;
  // 切った点は小数第4位で丸めるので、それより浅い重なりは触れていないとみなす
  if (f(deepest) >= -1e-3) return null;
  const edge = (outer: number) => {
    if (f(outer) <= 0) return outer;
    let inside = deepest;
    for (let i = 0; i < 50; i++) {
      const middle = (inside + outer) / 2;
      if (f(middle) <= 0) inside = middle;
      else outer = middle;
    }
    return inside;
  };
  return [edge(0), edge(1)] as const;
}

const round = (p: Point): Point => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4];

function eraseStroke(stroke: Stroke, a: Point, b: Point, radius: number): readonly Stroke[] {
  const left = Math.min(a[0], b[0]) - radius;
  const right = Math.max(a[0], b[0]) + radius;
  const top = Math.min(a[1], b[1]) - radius;
  const bottom = Math.max(a[1], b[1]) + radius;

  const pieces: Point[][] = [];
  let piece: Point[] = [stroke.points[0]!];
  let changed = false;
  for (let i = 1; i < stroke.points.length; i++) {
    const p = stroke.points[i - 1]!;
    const q = stroke.points[i]!;
    const isFar =
      Math.max(p[0], q[0]) < left ||
      Math.min(p[0], q[0]) > right ||
      Math.max(p[1], q[1]) < top ||
      Math.min(p[1], q[1]) > bottom;
    const range = isFar ? null : erasedRange(p, q, a, b, radius);
    if (range) {
      changed = true;
      if (range[0] > 0) piece.push(round(lerp(p, q, range[0])));
      pieces.push(piece);
      piece = range[1] < 1 ? [round(lerp(p, q, range[1])), q] : [];
    } else {
      if (!piece.length) piece.push(p);
      piece.push(q);
    }
  }
  if (!changed) return [stroke];
  pieces.push(piece);
  // 目に見えないほど短い切れはしは残さない
  return pieces
    .filter((points) => points.length > 1 && pathLength(points) > radius / 10)
    .map((points) => ({ ...stroke, id: newId(), points }));
}

/** 消しゴムを from から to へ動かしたときに残る線。何も消えなければ同じ配列を返す */
export function erase(
  strokes: readonly Stroke[],
  from: Point,
  to: Point,
  radius: number,
): readonly Stroke[] {
  const result = strokes.flatMap((stroke) => eraseStroke(stroke, from, to, radius));
  const same = result.length === strokes.length && result.every((s, i) => s === strokes[i]);
  return same ? strokes : result;
}
