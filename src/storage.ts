import { EMPTY, type Doc } from './model';

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const STORAGE_KEY = 'border-line';
const VERSION = 1;

/**
 * ok: 続きから / empty: 初めて / recovered: 壊れていたので別名で残した /
 * locked: 壊れていて別名でも残せない（上書きしてはいけない）
 */
export type LoadStatus = 'ok' | 'empty' | 'recovered' | 'locked';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isPoint = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
const isStroke = (v: unknown) =>
  isObject(v) &&
  typeof v.id === 'string' &&
  Array.isArray(v.points) &&
  v.points.length > 1 &&
  v.points.every(isPoint);
const isLabel = (v: unknown) =>
  isObject(v) &&
  typeof v.id === 'string' &&
  typeof v.text === 'string' &&
  Number.isFinite(v.x) &&
  Number.isFinite(v.y);

function parse(raw: string): Doc | null {
  try {
    const data: unknown = JSON.parse(raw);
    if (!isObject(data) || data.version !== VERSION) return null;
    const { strokes, labels } = data;
    if (!Array.isArray(strokes) || !strokes.every(isStroke)) return null;
    if (!Array.isArray(labels) || !labels.every(isLabel)) return null;
    return { strokes, labels };
  } catch {
    return null;
  }
}

export function load(store: Store | null): { doc: Doc; status: LoadStatus } {
  let raw: string | null = null;
  try {
    raw = store?.getItem(STORAGE_KEY) ?? null;
  } catch {
    // 読めない設定のブラウザ。保存するときに知らせる
  }
  if (!store || raw === null) return { doc: EMPTY, status: 'empty' };
  const doc = parse(raw);
  if (doc) return { doc, status: 'ok' };
  try {
    store.setItem(`${STORAGE_KEY}-broken-${Date.now()}`, raw);
    // 控えが残せたので、次に開くときは白紙から（控えが増えないようにする）
    store.removeItem(STORAGE_KEY);
    return { doc: EMPTY, status: 'recovered' };
  } catch {
    return { doc: EMPTY, status: 'locked' };
  }
}

export function save(store: Store | null, doc: Doc): boolean {
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify({ version: VERSION, ...doc }));
    return true;
  } catch {
    return false;
  }
}
