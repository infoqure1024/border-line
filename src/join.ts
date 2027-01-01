import { distance, lerp, pathLength, simplify } from './geometry';
import { DEFAULT_COLOR, newId, type Point, type Stroke } from './model';
import type { Size } from './viewport';

/** 線のはしどうしがこれより近ければ、継ぎ足したとみなす（画面の px） */
const JOIN_DISTANCE = 16;
/** つなぎ目の両側で、描き直す長さ（画面の px）。重なりを取りのぞけるよう JOIN_DISTANCE より長くする */
const TRIM = 20;
/** これより急に折り返すときは、わざと作った角とみなす（120度） */
const SHARPEST = Math.cos((120 * Math.PI) / 180);

const reversed = (points: readonly Point[]) => [...points].reverse();
const isSame = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];

/** 始まりから length だけ取りのぞく。残りが必ずあるよう、取りのぞくのは半分までにする */
function trimStart(points: readonly Point[], length: number): Point[] {
  let rest = Math.min(length, pathLength(points) / 2);
  for (let i = 1; i < points.length; i++) {
    const step = distance(points[i - 1]!, points[i]!);
    if (rest < step) return [lerp(points[i - 1]!, points[i]!, rest / step), ...points.slice(i)];
    rest -= step;
  }
  return [...points];
}

/** 線の始まりでの、外へ向かう向き（長さ1） */
function outward(points: readonly Point[], reach: number): Point {
  const [inside] = trimStart(points, reach) as [Point];
  const [x, y] = points[0]!;
  const length = distance(inside, [x, y]) || 1;
  return [(x - inside[0]) / length, (y - inside[1]) / length];
}

const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];

/**
 * a と b の始まりどうしを、なめらかな曲線でつなぐ。a は逆向きになる。
 * 鋭く折り返すときや、重なりが大きすぎるときは null
 */
function bridge(a: readonly Point[], b: readonly Point[], unit: number, { width, height }: Size) {
  const restA = trimStart(a, TRIM * unit);
  const restB = trimStart(b, TRIM * unit);
  const from = restA[0]!;
  const to = restB[0]!;
  const directionA = outward(restA, TRIM * unit);
  const directionB = outward(restB, TRIM * unit);
  const gap: Point = [to[0] - from[0], to[1] - from[1]];
  const turn = -dot(directionA, directionB);
  if (turn < SHARPEST || dot(gap, directionA) <= 0) return null;

  const length = Math.hypot(...gap);
  const handle = length / 3;
  const c1: Point = [from[0] + directionA[0] * handle, from[1] + directionA[1] * handle];
  const c2: Point = [to[0] + directionB[0] * handle, to[1] + directionB[1] * handle];
  const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));
  const count = Math.max(4, Math.ceil(length / (2 * unit)));
  const curve = Array.from({ length: count + 1 }, (_, i): Point => {
    const t = i / count;
    const s = 1 - t;
    const at = (axis: 0 | 1) =>
      s ** 3 * from[axis] + 3 * s * s * t * c1[axis] + 3 * s * t * t * c2[axis] + t ** 3 * to[axis];
    return [clamp(at(0), width), clamp(at(1), height)];
  });
  return { restA, restB, curve: simplify(curve, 0.1 * unit) };
}

/** 引いた線の始まりや終わりが、同じ色の線のはしに近ければ、なめらかな1本につなぐ */
export function join(
  strokes: readonly Stroke[],
  added: Stroke,
  unit: number,
  size: Size,
): readonly Stroke[] {
  const colorOf = (stroke: Stroke) => stroke.color ?? DEFAULT_COLOR;
  // 地図の端で終わった線は、その先へ続かない
  const isInside = ([x, y]: Point) => x > 0 && x < size.width && y > 0 && y < size.height;
  const isNear = (a: Point, b: Point) =>
    isInside(a) && isInside(b) && distance(a, b) <= JOIN_DISTANCE * unit;

  let points = added.points;
  const used = new Set<Stroke>();

  /** points の始まりに、一番近い線をつなぐ */
  const extendStart = () => {
    const start = points[0]!;
    const near = strokes
      .filter((s) => colorOf(s) === colorOf(added) && !used.has(s))
      // 輪になった線には、はしがない
      .filter((s) => !isSame(s.points[0]!, s.points.at(-1)!))
      .flatMap((stroke) => [
        { stroke, other: stroke.points },
        { stroke, other: reversed(stroke.points) },
      ])
      .filter(({ other }) => isNear(other[0]!, start))
      .sort((a, b) => distance(a.other[0]!, start) - distance(b.other[0]!, start));
    for (const { stroke, other } of near) {
      const link = bridge(other, points, unit, size);
      if (!link) continue;
      used.add(stroke);
      points = [
        ...link.restA.slice(1).reverse(),
        ...link.curve,
        ...link.restB.slice(1),
      ];
      return;
    }
  };

  extendStart();
  const backward = reversed(points);
  // 前の線の反対側のはしにもどってきたら、輪にする
  const ring =
    used.size && isNear(points[0]!, backward[0]!) ? bridge(backward, points, unit, size) : null;
  if (ring) {
    const body = trimStart(trimStart(points, TRIM * unit).reverse(), TRIM * unit).reverse();
    points = [...body.slice(0, -1), ...ring.curve];
  } else {
    points = backward;
    extendStart();
    points = reversed(points);
  }
  if (!used.size) return [...strokes, added];

  const round = (value: number) => Math.round(value * 1000) / 1000;
  const joined = points.map(([x, y]): Point => [round(x), round(y)]);
  return [
    ...strokes.filter((stroke) => !used.has(stroke)),
    { ...added, id: newId(), points: joined },
  ];
}
