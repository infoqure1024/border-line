import { expect, test } from 'vitest';
import map from '../src/map-data.json';

test('地図は幅2000で、島や大陸ごとに分かれている', () => {
  expect(map.width).toBe(2000);
  expect(map.land.length).toBeGreaterThan(1000);
});

test('どの地域も地図の範囲に収まっている', () => {
  expect(Object.keys(map.regions)).toEqual([
    'world', 'asia', 'europe', 'africa', 'northAmerica', 'southAmerica', 'oceania',
  ]);
  for (const [x0, y0, x1, y1] of Object.values(map.regions)) {
    expect(x0).toBeGreaterThanOrEqual(0);
    expect(y0).toBeGreaterThanOrEqual(0);
    expect(x1).toBeLessThanOrEqual(map.width);
    expect(y1).toBeLessThanOrEqual(map.height);
    expect(x1).toBeGreaterThan(x0!);
    expect(y1).toBeGreaterThan(y0!);
  }
});
