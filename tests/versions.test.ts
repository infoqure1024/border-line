import { expect, test } from 'vitest';
import { EMPTY, type Doc } from '../src/model';
import { MapStore } from '../src/storage';
import { SavedMaps, SAVED_PREFIX } from '../src/versions';

class MemoryStore {
  data = new Map<string, string>();
  limit = Infinity;
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    let used = key.length + value.length;
    for (const [k, v] of this.data) if (k !== key) used += k.length + v.length;
    if (used > this.limit) throw new Error('QuotaExceededError');
    this.data.set(key, value);
  }
}

const named = (text: string): Doc => ({
  strokes: [{ id: 's', points: [[1, 2], [3, 4]], color: '#12ab34' }],
  labels: [{ id: 'l', x: 1, y: 2, text }],
});

test('いくつも保存でき、新しい順に並び、内容がそのまま残る', () => {
  const store = new MemoryStore();
  const maps = new SavedMaps(store);
  expect(maps.add('一つ目', named('a'), 1000)).toBe(true);
  expect(maps.add('二つ目', named('b'), 2000)).toBe(true);
  const list = new SavedMaps(store).list();
  expect(list.map(({ name, savedAt, doc }) => ({ name, savedAt, doc }))).toEqual([
    { name: '二つ目', savedAt: 2000, doc: named('b') },
    { name: '一つ目', savedAt: 1000, doc: named('a') },
  ]);
});

test('名前がないときは、使っていない番号を付ける', () => {
  const maps = new SavedMaps(new MemoryStore());
  maps.add('', named('a'), 1);
  maps.add('地図7', named('a'), 2);
  maps.add('', named('a'), 3);
  expect(maps.list().map((m) => m.name)).toEqual(['地図8', '地図7', '地図1']);
});

test('選んだ地図だけを消す。かいている地図には触れない', () => {
  const store = new MemoryStore();
  new MapStore(store).save(named('いま'));
  const maps = new SavedMaps(store);
  maps.add('a', named('a'), 1);
  maps.add('b', named('b'), 2);
  maps.remove(maps.list()[0]!.key);
  expect(maps.list().map((m) => m.name)).toEqual(['a']);
  expect(new MapStore(store).open().doc).toEqual(named('いま'));
});

test('壊れた地図は並べず、データは残す。ほかの地図は使える', () => {
  const store = new MemoryStore();
  const maps = new SavedMaps(store);
  maps.add('a', named('a'), 1);
  for (const raw of ['{こわれた', 'null', JSON.stringify({ version: 1, strokes: [], labels: [] })]) {
    store.setItem(SAVED_PREFIX + raw.length, raw);
  }
  expect(maps.list().map((m) => m.name)).toEqual(['a']);
  expect(store.length).toBe(4);
});

test('空きが足りないときは保存せず、ふだんの保存に使う空きを残す', () => {
  const store = new MemoryStore();
  const current = new MapStore(store);
  current.save(named('あ'.repeat(1000)));
  const before = [...store.data];
  // 保存そのものは入るが、その後の自動保存に使う空きがなくなる大きさ
  store.limit = 3000;
  expect(new SavedMaps(store).add('a', named('あ'.repeat(1000)), 1)).toBe(false);
  expect([...store.data]).toEqual(before);
  expect(current.save(named('い'.repeat(1100)))).toBe(true);
});

test('保存場所が使えなくても落ちない', () => {
  const fail = () => {
    throw new Error('x');
  };
  const broken = { get length(): number { return fail(); }, key: fail, getItem: fail, setItem: fail, removeItem: fail };
  for (const store of [null, broken]) {
    const maps = new SavedMaps(store);
    expect(maps.list()).toEqual([]);
    expect(maps.add('a', EMPTY, 1)).toBe(false);
    expect(() => maps.remove('a')).not.toThrow();
  }
});
