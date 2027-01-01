import { expect, test } from 'vitest';
import { loadSettings, saveSettings, SETTINGS_KEY } from '../src/settings';

const storeOf = (raw: string | null) => {
  let value = raw;
  return { getItem: () => value, setItem: (_: string, next: string) => void (value = next), removeItem() {} };
};

test('初めはオン。選んだ内容は残る', () => {
  const store = storeOf(null);
  expect(loadSettings(store)).toEqual({ smoothJoints: true });
  saveSettings(store, { smoothJoints: false });
  expect(loadSettings(store)).toEqual({ smoothJoints: false });
});

test.each(['{こわれた', 'null', '{"smoothJoints":"x"}'])('読めない設定（%s）は、初めの設定にもどる', (raw) => {
  expect(loadSettings(storeOf(raw))).toEqual({ smoothJoints: true });
});

test('保存場所が使えなくても落ちない', () => {
  const broken = {
    getItem() { throw new Error('x'); },
    setItem() { throw new Error('x'); },
    removeItem() {},
  };
  for (const store of [null, broken]) {
    expect(loadSettings(store)).toEqual({ smoothJoints: true });
    expect(() => saveSettings(store, { smoothJoints: false })).not.toThrow();
  }
  expect(SETTINGS_KEY).not.toBe('border-line');
});
