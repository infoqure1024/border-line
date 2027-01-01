import map from './map-data.json';
import { DEFAULT_COLOR, type Doc, type Label, type Point, type Stroke } from './model';
import { wrapName } from './text';
import { printArea, toScreen, type Size, type View } from './viewport';

const LINE_WIDTH = 3;
const COAST_WIDTH = 1;
const LINE_HEIGHT = 20;
/** A4横から10mmずつの余白を除いた大きさ。高さは、端数で2ページ目に送られないよう 1mm 小さくする（style.css の --paper-height と同じ） */
const PAPER_RATIO = 277 / 189;
export const ERASER_RADIUS = 14;

function create<K extends keyof SVGElementTagNameMap>(
  name: K,
  attributes: Record<string, string | number> = {},
  ...children: Node[]
): SVGElementTagNameMap[K] {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  element.append(...children);
  return element;
}

const pathData = (points: readonly Point[]) => 'M' + points.map((p) => p.join(' ')).join('L');

/** 地図・線・名前を SVG に描く。線の太さと文字の大きさは、拡大しても画面上で同じに保つ */
export class Renderer {
  readonly #svg: SVGSVGElement;
  readonly #sea = create('rect', {
    class: 'sea',
    fill: '#d3e9f5',
    width: map.width,
    height: map.height,
  });
  readonly #land = create('g', { class: 'land' });
  readonly #strokes = create('g', { class: 'strokes' });
  readonly #world = create('g', { class: 'world' }, this.#sea, this.#land, this.#strokes);
  readonly #labels = create('g', { class: 'labels' });
  /** 印刷のときだけ、印刷する範囲が紙いっぱいになるよう拡大する（style.css） */
  readonly #paper = create('g', { class: 'paper' }, this.#world, this.#labels);
  readonly #live = create('path', { class: 'live' });
  readonly #eraser = create('circle', { class: 'eraser', r: ERASER_RADIUS });
  readonly #strokeElements = new Map<string, SVGPathElement>();
  readonly #labelElements = new Map<string, { label: Label; element: SVGGElement }>();
  #view: View = { cx: 0, cy: 0, scale: 1 };
  #size: Size = { width: 1, height: 1 };

  constructor(svg: SVGSVGElement) {
    this.#svg = svg;
    this.#land.append(...map.land.map((d) => create('path', { d })));
    svg.append(this.#paper, this.#eraser);
    this.setEraser(null);
  }

  setView(view: View, size: Size) {
    this.#view = view;
    this.#size = size;
    this.#svg.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
    this.#setPaper();
    const [x, y] = toScreen(view, size, [0, 0]);
    this.#world.setAttribute('transform', `translate(${x} ${y}) scale(${view.scale})`);
    this.#land.setAttribute('stroke-width', String(COAST_WIDTH / view.scale));
    this.#strokes.setAttribute('stroke-width', String(LINE_WIDTH / view.scale));
    for (const { label, element } of this.#labelElements.values()) this.#place(label, element);
  }

  #setPaper() {
    const { width, height } = this.#size;
    const area = printArea(this.#view, this.#size, map, PAPER_RATIO);
    const [x, y] = toScreen(this.#view, this.#size, [area.x, area.y]);
    const ratio = area.width / area.height;
    // 紙の上の SVG は範囲と同じ比になる。viewBox はその中央に収まるので、見える高さは次のようになる
    const visibleHeight = Math.max(height, width / ratio);
    const zoom = visibleHeight / (area.height * this.#view.scale);
    const left = (width - visibleHeight * ratio) / 2 - x * zoom;
    const top = (height - visibleHeight) / 2 - y * zoom;
    this.#svg.style.setProperty('--ratio', String(ratio));
    this.#svg.style.setProperty(
      '--paper-transform',
      `translate(${left}px, ${top}px) scale(${zoom})`,
    );
  }

  setDoc({ strokes, labels }: Doc) {
    this.#setStrokes(strokes);
    this.#setLabels(labels);
  }

  setLive(points: readonly Point[] | null, color = DEFAULT_COLOR) {
    if (points && points.length > 1) {
      this.#live.setAttribute('d', pathData(points));
      this.#live.setAttribute('stroke', color);
      this.#strokes.append(this.#live);
    } else {
      this.#live.remove();
    }
  }

  setEraser(at: Point | null) {
    this.#eraser.style.display = at ? '' : 'none';
    if (at) {
      this.#eraser.setAttribute('cx', String(at[0]));
      this.#eraser.setAttribute('cy', String(at[1]));
    }
  }

  labelAt(target: EventTarget | null) {
    const element = target instanceof Element ? target.closest<SVGGElement>('.label') : null;
    return element?.dataset.id ?? null;
  }

  #setStrokes(strokes: readonly Stroke[]) {
    // 線の中身は変わらない（消しゴムで切ると新しい id になる）ので、増減だけを反映する
    const ids = new Set(strokes.map((s) => s.id));
    for (const [id, element] of this.#strokeElements) {
      if (ids.has(id)) continue;
      element.remove();
      this.#strokeElements.delete(id);
    }
    for (const { id, points, color = DEFAULT_COLOR } of strokes) {
      if (this.#strokeElements.has(id)) continue;
      const element = create('path', { d: pathData(points), stroke: color });
      this.#strokeElements.set(id, element);
      this.#strokes.append(element);
    }
  }

  #setLabels(labels: readonly Label[]) {
    const ids = new Set(labels.map((l) => l.id));
    for (const [id, { element }] of this.#labelElements) {
      if (ids.has(id)) continue;
      element.remove();
      this.#labelElements.delete(id);
    }
    for (const label of labels) {
      const old = this.#labelElements.get(label.id);
      if (old?.label === label) continue;
      let element = old?.element;
      if (!element) {
        element = create('g', { class: 'label', 'data-id': label.id });
        this.#labels.append(element);
      }
      if (old?.label.text !== label.text) this.#write(label.text, element);
      this.#place(label, element);
      this.#labelElements.set(label.id, { label, element });
    }
  }

  #write(name: string, element: SVGGElement) {
    const lines = wrapName(name);
    const firstLine = (-(lines.length - 1) * LINE_HEIGHT) / 2;
    const text = create('text');
    lines.forEach((line, i) => {
      const span = create('tspan', { x: 0, y: firstLine + i * LINE_HEIGHT, dy: '0.35em' });
      span.textContent = line;
      text.append(span);
    });
    element.replaceChildren(text);
    // 文字のすき間や小さな名前も指で押せるよう、見えない四角を敷く
    const width = Math.max(44, text.getBBox().width + 12);
    const height = Math.max(44, lines.length * LINE_HEIGHT + 8);
    element.prepend(create('rect', { x: -width / 2, y: -height / 2, width, height }));
  }

  #place(label: Label, element: SVGGElement) {
    const [x, y] = toScreen(this.#view, this.#size, [label.x, label.y]);
    element.setAttribute('transform', `translate(${x} ${y})`);
  }
}
