import type { Store } from './storage';

export interface Settings {
  /** 線を継ぎ足したとき、つなぎ目をなめらかにする */
  readonly smoothJoints: boolean;
}

export const SETTINGS_KEY = 'border-line-settings';
const DEFAULTS: Settings = { smoothJoints: true };

export function loadSettings(store: Store | null): Settings {
  try {
    const data = JSON.parse(store?.getItem(SETTINGS_KEY) ?? '{}');
    return typeof data.smoothJoints === 'boolean' ? { smoothJoints: data.smoothJoints } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(store: Store | null, settings: Settings) {
  try {
    store?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 残せなくても、開いている間は使える
  }
}
