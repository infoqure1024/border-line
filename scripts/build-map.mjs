// Natural Earth の海岸線を、アプリで使う SVG パスに変換する。
// 太平洋を中央にするため、西経30度を地図の左右の端にする。
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { geoPath, geoProjection } from 'd3-geo';
import { feature } from 'topojson-client';

const WIDTH = 2000;
const CENTER_LONGITUDE = 150;

const topology = JSON.parse(
  readFileSync(createRequire(import.meta.url).resolve('world-atlas/land-50m.json'), 'utf8'),
);

// ミラー図法。端にあるヨーロッパも傾かずに表示できる
const millerY = (phi) => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * phi));
const scale = WIDTH / (2 * Math.PI);
// 国のない両極の近くは切り取り、その分ほかの地域を大きく見せる
const radians = (degrees) => (degrees * Math.PI) / 180;
const top = millerY(radians(84.5)) * scale;
const height = Math.round(top - millerY(radians(-80)) * scale);

const projection = geoProjection((lambda, phi) => [lambda, millerY(phi)])
  .rotate([-CENTER_LONGITUDE, 0])
  .scale(scale)
  .translate([WIDTH / 2, top])
  .clipExtent([[0, 0], [WIDTH, height]])
  .precision(0.1);
const path = geoPath(projection).digits(2);

// 1つの島・大陸ごとに分けると、画面外の描画をブラウザが省ける
const geometry = feature(topology, topology.objects.land);
const polygons = (geometry.features ?? [geometry]).flatMap(({ geometry: g }) =>
  g.type === 'Polygon' ? [g.coordinates] : g.coordinates,
);
const land = polygons
  .map((coordinates) => path({ type: 'Polygon', coordinates }))
  .filter(Boolean);

// 西・南・東・北（度）
const bounds = {
  asia: [25, -12, 150, 56],
  europe: [-25, 34, 62, 71.5],
  africa: [-19, -36, 53, 38],
  northAmerica: [-170, 6, -52, 75],
  southAmerica: [-83, -57, -33, 14],
  oceania: [110, -48, 180, 10],
};
const round = (n) => Math.round(n * 10) / 10;
const regions = { world: [0, 0, WIDTH, height] };
for (const [name, [west, south, east, north]] of Object.entries(bounds)) {
  regions[name] = [...projection([west, north]), ...projection([east, south])].map(round);
}

writeFileSync(
  new URL('../src/map-data.json', import.meta.url),
  JSON.stringify({ width: WIDTH, height, regions, land }) + '\n',
);
console.log(`land: ${land.length}, height: ${height}`, regions);
