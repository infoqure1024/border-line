import { expect, test } from 'vitest';
import { cleanName, countChars, MAX_NAME, wrapName } from '../src/text';

test('40文字は10文字ずつ4行になる', () => {
  expect(MAX_NAME).toBe(40);
  const lines = wrapName('あ'.repeat(40));
  expect(lines).toEqual(Array(4).fill('あ'.repeat(10)));
});

test('10文字以内は1行', () => {
  expect(wrapName('モンゴル')).toEqual(['モンゴル']);
});

test('絵文字の旗や特別な漢字も1文字と数え、途中で切らない', () => {
  expect(countChars('🇯🇵日本𠮷')).toBe(4);
  expect(wrapName('🇯🇵'.repeat(11))).toEqual(['🇯🇵'.repeat(10), '🇯🇵']);
});

test('前後の空白を除く。空白だけなら空になる', () => {
  expect(cleanName('　日本 ')).toBe('日本');
  expect(cleanName(' 　 ')).toBe('');
});
