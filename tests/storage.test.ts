import { expect, test } from 'vitest';
import { EMPTY, type Doc } from '../src/model';
import { load, save, STORAGE_KEY, type Store } from '../src/storage';

class MemoryStore implements Store {
  data = new Map<string, string>();
  full = false;
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    if (this.full) throw new Error('QuotaExceededError');
    this.data.set(key, value);
  }
}

const doc: Doc = {
  strokes: [{ id: 's', points: [[1, 2], [3.25, 4.5]] }],
  labels: [{ id: 'l', x: 10, y: 20, text: 'モンゴル' }],
};

test('保存した内容をそのまま読み込める', () => {
  const store = new MemoryStore();
  expect(save(store, doc)).toBe(true);
  expect(load(store)).toEqual({ doc, status: 'ok' });
});

test('初めてのときは白紙', () => {
  expect(load(new MemoryStore())).toEqual({ doc: EMPTY, status: 'empty' });
});

test.each([
  ['JSONでない', '{こわれた'],
  ['別の版', JSON.stringify({ version: 99, strokes: [], labels: [] })],
  ['null', 'null'],
  ['座標が数でない', JSON.stringify({ version: 1, strokes: [{ id: 'a', points: [[0, 'x']] }], labels: [] })],
  ['名前がない', JSON.stringify({ version: 1, strokes: [], labels: [{ id: 'a', x: 0, y: 0 }] })],
])('壊れたデータ（%s）は別名で残して白紙で始める', (_, raw) => {
  const store = new MemoryStore();
  store.setItem(STORAGE_KEY, raw);
  expect(load(store)).toEqual({ doc: EMPTY, status: 'recovered' });
  save(store, doc);
  const backups = [...store.data].filter(([key]) => key !== STORAGE_KEY);
  expect(backups.map(([, value]) => value)).toEqual([raw]);
});

test('壊れたデータの控えは、開き直しても増えない', () => {
  const store = new MemoryStore();
  store.setItem(STORAGE_KEY, '{こわれた');
  load(store);
  expect(load(store)).toEqual({ doc: EMPTY, status: 'empty' });
  load(store);
  expect([...store.data.values()]).toEqual(['{こわれた']);
});

test('壊れたデータを残せないときは、元のデータに触らない', () => {
  const store = new MemoryStore();
  store.setItem(STORAGE_KEY, '{こわれた');
  store.full = true;
  expect(load(store)).toEqual({ doc: EMPTY, status: 'locked' });
  expect(store.data.get(STORAGE_KEY)).toBe('{こわれた');
});

test('保存できないときは false を返し、落ちない', () => {
  const store = new MemoryStore();
  store.full = true;
  expect(save(store, doc)).toBe(false);
  expect(save(null, doc)).toBe(false);
  expect(load(null)).toEqual({ doc: EMPTY, status: 'empty' });
});
