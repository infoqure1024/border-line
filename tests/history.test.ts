import { expect, test } from 'vitest';
import { History } from '../src/history';
import type { Doc } from '../src/model';

const doc = (n: number): Doc => ({ strokes: [], labels: [{ id: 'a', x: n, y: 0, text: 'a' }] });
const value = (h: History) => h.present.labels[0]!.x;

test('直近50回までもどせる', () => {
  const h = new History(doc(0));
  for (let i = 1; i <= 51; i++) h.commit(doc(i));
  let count = 0;
  while (h.canUndo) {
    h.undo();
    count++;
  }
  expect(count).toBe(50);
  expect(value(h)).toBe(1);
});

test('もどした後にやり直せる。新しい操作をするとやり直しは消える', () => {
  const h = new History(doc(0));
  h.commit(doc(1));
  h.commit(doc(2));
  h.undo();
  expect(value(h)).toBe(1);
  h.redo();
  expect(value(h)).toBe(2);
  h.undo();
  h.commit(doc(3));
  expect(h.canRedo).toBe(false);
  h.undo();
  expect(value(h)).toBe(1);
});

test('履歴がないときは何も起きない', () => {
  const h = new History(doc(0));
  h.undo();
  h.redo();
  expect(value(h)).toBe(0);
});
