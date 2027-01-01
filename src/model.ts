/** 地図上の座標。画面の大きさや拡大率には左右されない */
export type Point = readonly [number, number];

export interface Stroke {
  readonly id: string;
  readonly points: readonly Point[];
  /** #rrggbb。色を選べなかった版で引いた線にはなく、DEFAULT_COLOR で表示する */
  readonly color?: string;
}

export interface Label {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

export interface Doc {
  readonly strokes: readonly Stroke[];
  readonly labels: readonly Label[];
}

export const DEFAULT_COLOR = '#c8102e';

export const EMPTY: Doc = { strokes: [], labels: [] };

const session = Date.now().toString(36);
let count = 0;

// crypto.randomUUID は http の校内サーバーでは使えないため、自前で作る
export const newId = () => `${session}-${(count++).toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
