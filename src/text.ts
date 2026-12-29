export const MAX_NAME = 40;
const LINE = 10;

// 絵文字などを途中で切らないよう、見た目の1文字ずつに分ける
const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });
const chars = (text: string) => Array.from(segmenter.segment(text), (s) => s.segment);

export const cleanName = (text: string) => text.trim();
export const countChars = (text: string) => chars(text).length;

export function wrapName(text: string): string[] {
  const all = chars(text);
  const lines: string[] = [];
  for (let i = 0; i < all.length; i += LINE) lines.push(all.slice(i, i + LINE).join(''));
  return lines;
}
