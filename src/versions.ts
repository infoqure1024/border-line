import { newId, type Doc } from './model';
import { parse, serialize, type Store } from './storage';

export type ListableStore = Store & Pick<Storage, 'key' | 'length'>;

export const SAVED_PREFIX = 'border-line-saved-';
/** 保存した後も、かいている地図の自動保存と控えのために残しておく空き（文字数） */
const SPARE = 50_000;

export interface SavedMap {
  readonly key: string;
  readonly name: string;
  readonly savedAt: number;
  readonly doc: Doc;
}

/** 名前を付けて保存した地図。1つが壊れてもほかに影響しないよう、1枚ずつ別のキーに置く */
export class SavedMaps {
  readonly #store: ListableStore | null;

  constructor(store: ListableStore | null) {
    this.#store = store;
  }

  /** 新しい順。読めないものは、データを残したまま飛ばす */
  list(): SavedMap[] {
    const maps: SavedMap[] = [];
    try {
      for (let i = 0; i < (this.#store?.length ?? 0); i++) {
        const key = this.#store!.key(i);
        const map = key?.startsWith(SAVED_PREFIX) ? this.#load(key) : null;
        if (map) maps.push(map);
      }
    } catch {
      // 読めない設定のブラウザ。保存するときに知らせる
    }
    return maps.sort((a, b) => b.savedAt - a.savedAt);
  }

  /** 名前が空なら「地図1」のような番号を付ける。空きが足りなければ何も変えずに false */
  add(name: string, doc: Doc, savedAt = Date.now()): boolean {
    const store = this.#store;
    if (!store) return false;
    const key = SAVED_PREFIX + newId();
    const spareKey = `${key}-spare`;
    const body = serialize(doc);
    try {
      const data = { ...JSON.parse(body), name: name || this.#nextName(), savedAt };
      store.setItem(key, JSON.stringify(data));
      // 空きを使い切ると、かいている地図の自動保存ができなくなる
      store.setItem(spareKey, ' '.repeat(body.length + SPARE));
      store.removeItem(spareKey);
      return true;
    } catch {
      this.remove(key);
      return false;
    }
  }

  remove(key: string) {
    try {
      this.#store?.removeItem(key);
    } catch {
      // 使えない保存場所には、消すものもない
    }
  }

  #load(key: string): SavedMap | null {
    const raw = this.#store!.getItem(key);
    const doc = raw === null ? null : parse(raw);
    if (!doc) return null;
    const { name, savedAt } = JSON.parse(raw!);
    return typeof name === 'string' && Number.isFinite(savedAt) ? { key, name, savedAt, doc } : null;
  }

  #nextName() {
    const numbers = this.list().map(({ name }) => Number(/^地図(\d{1,6})$/.exec(name)?.[1] ?? 0));
    return `地図${Math.max(0, ...numbers) + 1}`;
  }
}
