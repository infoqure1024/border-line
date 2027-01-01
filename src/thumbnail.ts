import map from './map-data.json';
import { DEFAULT_COLOR, type Doc } from './model';

const WIDTH = 240;
const HEIGHT = Math.round((WIDTH * map.height) / map.width);
const SCALE = WIDTH / map.width;

function createCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  return canvas;
}

let base: HTMLCanvasElement | null = null;

/** 海と陸。どの絵でも同じなので、1回だけ描く */
function drawBase() {
  const canvas = createCanvas();
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#d3e9f5';
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.scale(SCALE, SCALE);
  context.fillStyle = '#fff';
  context.strokeStyle = '#7d8a94';
  context.lineWidth = 0.5 / SCALE;
  for (const d of map.land) {
    const path = new Path2D(d);
    context.fill(path, 'evenodd');
    context.stroke(path);
  }
  return canvas;
}

/** 保存した地図を見分けるための小さな絵。名前は読めない大きさになるので、場所だけを点で示す */
export function drawThumbnail({ strokes, labels }: Doc) {
  const canvas = createCanvas();
  const context = canvas.getContext('2d')!;
  context.drawImage((base ??= drawBase()), 0, 0);
  context.lineWidth = 2.5;
  context.lineCap = context.lineJoin = 'round';
  for (const { points, color = DEFAULT_COLOR } of strokes) {
    context.strokeStyle = color;
    context.beginPath();
    for (const [x, y] of points) context.lineTo(x * SCALE, y * SCALE);
    context.stroke();
  }
  context.fillStyle = '#22313f';
  for (const { x, y } of labels) {
    context.beginPath();
    context.arc(x * SCALE, y * SCALE, 3, 0, Math.PI * 2);
    context.fill();
  }
  return canvas;
}
