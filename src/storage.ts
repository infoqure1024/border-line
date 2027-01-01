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

const serialize = (doc: Doc) => JSON.stringify({ version: VERSION, ...doc });

/** same: 変わっていない / changed: 別の画面が保存した地図がある / lost: 消えたか、壊れて読めない */
export type Check = { kind: 'same' } | { kind: 'changed'; doc: Doc } | { kind: 'lost' };

/**
 * 保存場所とのやりとり。この画面が最後に読み書きした内容を覚えておき、
 * 自分の知らない内容（別の画面の地図や壊れたデータ）は、控えを残してから上書きする
 */
export class MapStore {
  readonly #store: Store | null;
  /** この画面が最後に読み書きした内容 */
  #known: string | null = null;
  /** check() が最後に見つけた内容 */
  #found: string | null = null;

  constructor(store: Store | null) {
    this.#store = store;
  }

  open(): { doc: Doc; status: LoadStatus } {
    const raw = this.#read();
    if (raw === null) return { doc: EMPTY, status: 'empty' };
    const doc = parse(raw);
    if (!doc) {
      if (this.#backUp(raw) === null) return { doc: EMPTY, status: 'locked' };
      // 次に開くときは白紙から始め、控えが増えないようにする
      this.#store?.removeItem(STORAGE_KEY);
      return { doc: EMPTY, status: 'recovered' };
    }
    this.#known = raw;
    return { doc, status: 'ok' };
  }

  save(doc: Doc): boolean {
    if (!this.#store) return false;
    const next = serialize(doc);
    const current = this.#read();
    const isForeign = current !== null && current !== this.#known && current !== next;
    const backup = isForeign ? this.#backUp(current) : null;
    if (isForeign && !backup) return false;
    try {
      this.#store.setItem(STORAGE_KEY, next);
      this.#known = next;
      return true;
    } catch {
      if (backup) {
        // 上書きできなかったので、控えをやめて元の状態にもどす。移していた場合は元の場所へ書き直す
        this.#store.removeItem(backup);
        if (this.#read() === null) this.#store.setItem(STORAGE_KEY, current!);
      }
      return false;
    }
  }

  /** 保存されている内容が、この画面の知らないうちに変わっていないか調べる */
  check(): Check {
    const raw = this.#read();
    if (raw === this.#known) return { kind: 'same' };
    const doc = raw === null ? null : parse(raw);
    if (!doc) return { kind: 'lost' };
    this.#found = raw;
    return { kind: 'changed', doc };
  }

  /** check() で見つけた地図を、この画面の地図として受け入れる */
  accept() {
    this.#known = this.#found;
  }

  #read() {
    try {
      return this.#store?.getItem(STORAGE_KEY) ?? null;
    } catch {
      return null; // 読めない設定のブラウザ。保存するときに知らせる
    }
  }

  /** 控えを残して、そのキーを返す。できなければ元のままにして null を返す */
  #backUp(raw: string): string | null {
    const store = this.#store!;
    const key = `${STORAGE_KEY}-backup-${Date.now()}`;
    try {
      store.setItem(key, raw);
      return key;
    } catch {
      // 二重に置く空きがない。写すのではなく移す
    }
    try {
      // 同じ内容を書き直せるか試し、まったく書けない状態で消してしまうのを防ぐ
      store.setItem(STORAGE_KEY, raw);
      store.removeItem(STORAGE_KEY);
    } catch {
      return null;
    }
    try {
      store.setItem(key, raw);
      return key;
    } catch {
      store.setItem(STORAGE_KEY, raw);
      return null;
    }
  }
}
