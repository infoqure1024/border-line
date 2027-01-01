import { expect, test } from 'vitest';
import { EMPTY, type Doc } from '../src/model';
import { MapStore, STORAGE_KEY, type Store } from '../src/storage';

/** 文字数の上限がある保存場所 */
class MemoryStore implements Store {
  data = new Map<string, string>();
  limit = Infinity;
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
  get backups() {
    return [...this.data].filter(([key]) => key !== STORAGE_KEY).map(([, value]) => value);
  }
}

const named = (text: string): Doc => ({ strokes: [], labels: [{ id: 'l', x: 10, y: 20, text }] });
const doc: Doc = { ...named('モンゴル'), strokes: [{ id: 's', points: [[1, 2], [3.25, 4.5]] }] };

test('保存した内容をそのまま読み込める', () => {
  const store = new MemoryStore();
  expect(new MapStore(store).save(doc)).toBe(true);
  expect(new MapStore(store).open()).toEqual({ doc, status: 'ok' });
});

test('初めてのときは白紙', () => {
  expect(new MapStore(new MemoryStore()).open()).toEqual({ doc: EMPTY, status: 'empty' });
});

test.each([
  ['JSONでない', '{こわれた'],
  ['別の版', JSON.stringify({ version: 99, strokes: [], labels: [] })],
  ['null', 'null'],
  ['座標が数でない', JSON.stringify({ version: 1, strokes: [{ id: 'a', points: [[0, 'x']] }], labels: [] })],
  ['名前がない', JSON.stringify({ version: 1, strokes: [], labels: [{ id: 'a', x: 0, y: 0 }] })],
])('壊れたデータ（%s）は別名で残して白紙で始める。控えは増えない', (_, raw) => {
  const store = new MemoryStore();
  store.setItem(STORAGE_KEY, raw);
  const maps = new MapStore(store);
  expect(maps.open()).toEqual({ doc: EMPTY, status: 'recovered' });
  expect(new MapStore(store).open()).toEqual({ doc: EMPTY, status: 'empty' });
  expect(maps.save(doc)).toBe(true);
  expect(store.backups).toEqual([raw]);
});

test('壊れたデータが大きく、控えをもう1つ作る空きがなくても、保存できる状態にもどる', () => {
  const store = new MemoryStore();
  const raw = '{' + 'x'.repeat(3000);
  store.limit = 5000;
  store.setItem(STORAGE_KEY, raw);
  const maps = new MapStore(store);
  expect(maps.open().status).toBe('recovered');
  expect(maps.save(doc)).toBe(true);
  expect(store.backups).toEqual([raw]);
});

test('壊れたデータを残せないときは元のデータに触らず、残せるようになったら保存できる', () => {
  const store = new MemoryStore();
  store.setItem(STORAGE_KEY, '{こわれた');
  store.limit = 0;
  const maps = new MapStore(store);
  expect(maps.open()).toEqual({ doc: EMPTY, status: 'locked' });
  expect(maps.save(doc)).toBe(false);
  expect([...store.data]).toEqual([[STORAGE_KEY, '{こわれた']]);

  // 元のデータはぎりぎり入るが、少し長い別名では入らない
  store.limit = STORAGE_KEY.length + '{こわれた'.length;
  expect(maps.save(doc)).toBe(false);
  expect([...store.data]).toEqual([[STORAGE_KEY, '{こわれた']]);

  store.limit = Infinity;
  expect(maps.save(doc)).toBe(true);
  expect(store.backups).toEqual(['{こわれた']);
});

test('保存できないときは false を返し、落ちない', () => {
  const store = new MemoryStore();
  store.limit = 0;
  expect(new MapStore(store).save(doc)).toBe(false);
  expect(new MapStore(null).save(doc)).toBe(false);
  expect(new MapStore(null).open()).toEqual({ doc: EMPTY, status: 'empty' });
  expect(new MapStore(null).check()).toEqual({ kind: 'same' });
});

test('保存に失敗した後も、自分の古い保存内容を「別の変更」とみなさない', () => {
  const store = new MemoryStore();
  const maps = new MapStore(store);
  maps.save(named('古い'));
  store.limit = 0;
  expect(maps.save(named('新しい'))).toBe(false);
  expect(maps.check()).toEqual({ kind: 'same' });
});

test('別のタブの地図を上書きするときは、控えを残す', () => {
  const store = new MemoryStore();
  const mine = new MapStore(store);
  const other = new MapStore(store);
  mine.save(named('自分'));
  other.open();
  other.save(named('別のタブ'));
  const theirs = store.getItem(STORAGE_KEY);
  expect(mine.check()).toEqual({ kind: 'changed', doc: named('別のタブ') });
  expect(mine.save(named('自分2'))).toBe(true);
  expect(store.backups).toEqual([theirs]);
  // 自分の地図になった後は、控えを増やさない
  mine.save(named('自分3'));
  expect(store.backups).toHaveLength(1);
});

test('別のタブの地図を受け入れた後は、控えなしで保存する', () => {
  const store = new MemoryStore();
  const mine = new MapStore(store);
  new MapStore(store).save(named('別のタブ'));
  mine.check();
  mine.accept();
  expect(mine.check()).toEqual({ kind: 'same' });
  expect(mine.save(doc)).toBe(true);
  expect(store.backups).toEqual([]);
});

test('保存した地図が消えたり壊れたりしたことがわかる', () => {
  const store = new MemoryStore();
  const maps = new MapStore(store);
  expect(maps.check()).toEqual({ kind: 'same' });
  maps.save(doc);
  store.removeItem(STORAGE_KEY);
  expect(maps.check()).toEqual({ kind: 'lost' });
  store.setItem(STORAGE_KEY, '{こわれた');
  expect(maps.check()).toEqual({ kind: 'lost' });
  expect(maps.save(doc)).toBe(true);
  expect(store.backups).toEqual(['{こわれた']);
});

test.each([
  ['控えを移すしかないほど', 1000],
  ['控えは写せるが新しい地図は入らないほど', 1600],
])('%s空きが少なく保存に失敗しても、別のタブの地図は元の場所に残る', (_, limit) => {
  const store = new MemoryStore();
  store.limit = limit;
  const mine = new MapStore(store);
  const other = new MapStore(store);
  expect(other.save(named('あ'.repeat(520)))).toBe(true);
  const theirs = store.getItem(STORAGE_KEY);

  // 控えと合わせて入らない大きさ
  const big = named('い'.repeat(limit === 1000 ? 420 : 900));
  for (let i = 0; i < 3; i++) expect(mine.save(big)).toBe(false);
  expect([...store.data]).toEqual([[STORAGE_KEY, theirs]]);
  expect(new MapStore(store).open()).toEqual({ doc: named('あ'.repeat(520)), status: 'ok' });
});

/** 何かを消して空きができた瞬間に、別のタブがその空きを使ってしまう保存場所 */
class RacingStore extends MemoryStore {
  override removeItem(key: string) {
    super.removeItem(key);
    this.limit = [...this.data].reduce((sum, [k, v]) => sum + k.length + v.length, 0);
  }
}

test.each([1000, 1600])('保存に失敗した瞬間に空きがなくなっても、別のタブの地図は消えない（上限%d文字）', (limit) => {
  const store = new RacingStore();
  store.limit = limit;
  const other = new MapStore(store);
  const mine = new MapStore(store);
  other.save(named('あ'.repeat(520)));
  expect(mine.save(named('い'.repeat(limit === 1000 ? 420 : 900)))).toBe(false);
  expect(new MapStore(store).open()).toEqual({ doc: named('あ'.repeat(520)), status: 'ok' });
});

test('壊れたデータを移す瞬間に空きがなくなっても、落ちずに始められる', () => {
  const store = new RacingStore();
  store.setItem(STORAGE_KEY, '{' + 'x'.repeat(700));
  store.limit = 1000;
  const maps = new MapStore(store);
  expect(maps.open()).toEqual({ doc: EMPTY, status: 'locked' });
  expect(maps.save(doc)).toBe(false);
});

test('線の色を保存でき、色のない前の版の線もそのまま読める', () => {
  const store = new MemoryStore();
  const points = [[1, 2], [3, 4]] as const;
  const colored: Doc = { strokes: [{ id: 'a', points }, { id: 'b', points, color: '#12ab34' }], labels: [] };
  new MapStore(store).save(colored);
  expect(new MapStore(store).open()).toEqual({ doc: colored, status: 'ok' });
});

test.each(['red', '#12345', 5, null])('色として読めない値（%s）は、壊れたデータとして扱う', (color) => {
  const store = new MemoryStore();
  store.setItem(
    STORAGE_KEY,
    JSON.stringify({ version: 1, strokes: [{ id: 'a', points: [[0, 0], [1, 1]], color }], labels: [] }),
  );
  expect(new MapStore(store).open().status).toBe('recovered');
});
