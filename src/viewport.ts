import type { Point } from './model';

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** 画面の中央に見えている地図上の場所と、拡大率（地図の 1 が画面の何 px か） */
export interface View {
  readonly cx: number;
  readonly cy: number;
  readonly scale: number;
}

export const MAX_SCALE = 30;

export const toMap = (view: View, size: Size, [x, y]: Point): Point => [
  view.cx + (x - size.width / 2) / view.scale,
  view.cy + (y - size.height / 2) / view.scale,
];

export const toScreen = (view: View, size: Size, [x, y]: Point): Point => [
  (x - view.cx) * view.scale + size.width / 2,
  (y - view.cy) * view.scale + size.height / 2,
];

export function clampView(view: View, size: Size, map: Size): View {
  const whole = Math.min(size.width / map.width, size.height / map.height);
  const scale = Math.max(whole, Math.min(MAX_SCALE, view.scale));
  const center = (value: number, screen: number, length: number) => {
    const half = screen / scale / 2;
    return half * 2 >= length ? length / 2 : Math.max(half, Math.min(length - half, value));
  };
  return {
    cx: center(view.cx, size.width, map.width),
    cy: center(view.cy, size.height, map.height),
    scale,
  };
}

export const panBy = (view: View, size: Size, map: Size, [dx, dy]: Point) =>
  clampView(
    { ...view, cx: view.cx - dx / view.scale, cy: view.cy - dy / view.scale },
    size,
    map,
  );

/** 画面上の at の下にある場所を動かさずに拡大・縮小する */
export function zoomAt(view: View, size: Size, map: Size, at: Point, factor: number) {
  const { scale } = clampView({ ...view, scale: view.scale * factor }, size, map);
  const [x, y] = toMap(view, size, at);
  return clampView(
    {
      cx: x - (at[0] - size.width / 2) / scale,
      cy: y - (at[1] - size.height / 2) / scale,
      scale,
    },
    size,
    map,
  );
}

export const fitBox = ([x0, y0, x1, y1]: readonly number[], size: Size, map: Size) =>
  clampView(
    {
      cx: (x0! + x1!) / 2,
      cy: (y0! + y1!) / 2,
      scale: Math.min(size.width / (x1! - x0!), size.height / (y1! - y0!)),
    },
    size,
    map,
  );

/**
 * 印刷する範囲（地図の座標）。見えている範囲から地図の外側の余白を除き、
 * 用紙が余らないよう、地図のある限り用紙の縦横の比 ratio まで広げる
 */
export function printArea(view: View, size: Size, map: Size, ratio: number) {
  const visible = (center: number, screen: number, length: number) => {
    const half = screen / view.scale / 2;
    return [Math.max(0, center - half), Math.min(length, center + half)] as const;
  };
  const [x0, x1] = visible(view.cx, size.width, map.width);
  const [y0, y1] = visible(view.cy, size.height, map.height);
  const width = Math.min(map.width, Math.max(x1 - x0, (y1 - y0) * ratio));
  const height = Math.min(map.height, Math.max(y1 - y0, (x1 - x0) / ratio));
  // 真ん中を保って広げ、地図の端を越える分は反対側へずらす
  const start = (from: number, to: number, length: number, max: number) =>
    Math.max(0, Math.min(max - length, (from + to - length) / 2));
  return {
    x: start(x0, x1, width, map.width),
    y: start(y0, y1, height, map.height),
    width,
    height,
  };
}
