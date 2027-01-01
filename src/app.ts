import { erase, exitPoint, pathLength, smooth } from './geometry';
import { attachGestures } from './gestures';
import { History } from './history';
import { join } from './join';
import map from './map-data.json';
import { DEFAULT_COLOR, EMPTY, newId, type Doc, type Label, type Point, type Stroke } from './model';
import { ERASER_RADIUS, Renderer } from './renderer';
import { loadSettings, saveSettings, SETTINGS_KEY } from './settings';
import { MapStore, STORAGE_KEY } from './storage';
import { drawThumbnail } from './thumbnail';
import { cleanName, countChars, MAX_NAME } from './text';
import { SavedMaps, SAVED_PREFIX, type SavedMap } from './versions';
import { clampView, fitBox, panBy, toMap, zoomAt, type Size, type View } from './viewport';

type Tool = 'line' | 'erase' | 'name' | 'move';
type Region = keyof typeof map.regions;

/** 書いた名前の上では、これより短い動きを、動かすのではなく触れただけとみなす（px）。指先は数 px ずれる */
const TAP_DISTANCE = 12;
/** 何もない場所には動かすものがないので、大きめのずれまで触れただけとみなす（px） */
const EMPTY_TAP_DISTANCE = 40;
const MIN_LINE = 3;

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const svg = $<SVGSVGElement>('#map');
const renderer = new Renderer(svg);

// ---- 保存 ----

const localStore = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();
const maps = new MapStore(localStore);

const loaded = maps.open();
/** いまの地図が保存できていない */
let isUnsaved = false;
const history = new History(loaded.doc);

const notice = $<HTMLElement>('#notice');
let noticeIsSaveError = false;

/** {漢字|よみ} の形で書いた部分に、ふりがなを付ける */
function withReadings(message: string) {
  const parts = message.split(/\{(.+?)\|(.+?)\}/);
  const nodes: Node[] = [];
  for (let i = 0; i < parts.length; i += 3) {
    nodes.push(document.createTextNode(parts[i]!));
    if (i + 1 >= parts.length) break;
    const ruby = document.createElement('ruby');
    const reading = document.createElement('rt');
    reading.textContent = parts[i + 2]!;
    ruby.append(parts[i + 1]!, reading);
    nodes.push(ruby);
  }
  return nodes;
}

function showNotice(message: string, isSaveError = false) {
  notice.hidden = false;
  notice.querySelector('p')!.replaceChildren(...withReadings(message));
  noticeIsSaveError = isSaveError;
}

notice.querySelector('button')!.addEventListener('click', () => (notice.hidden = true));

function persist() {
  isUnsaved = !maps.save(history.present);
  if (!isUnsaved) {
    if (noticeIsSaveError) notice.hidden = true;
  } else {
    showNotice('{保存|ほぞん}できませんでした。ページをとじると、かいたものが消えます。', true);
  }
}

if (loaded.status === 'recovered' || loaded.status === 'locked') {
  showNotice('前の地図を開けませんでした。新しい地図から始めます。');
}

// ---- 表示 ----

let size: Size = { width: 1, height: 1 };
let view: View = { cx: map.width / 2, cy: map.height / 2, scale: 0 };
let tool: Tool = 'line';

function setView(next: View) {
  view = next;
  renderer.setView(view, size);
}

new ResizeObserver(() => {
  const { width, height } = svg.getBoundingClientRect();
  // 印刷の準備で大きさが変わっても、見えている範囲は変えない
  if (!width || !height || matchMedia('print').matches) return;
  size = { width, height };
  setView(clampView(view, size, map));
}).observe(svg);

function setEnabled(selector: string, enabled: boolean) {
  $(selector).setAttribute('aria-disabled', String(!enabled));
}

function refresh() {
  const { strokes, labels } = history.present;
  renderer.setDoc(history.present);
  setEnabled('#undo', history.canUndo);
  setEnabled('#redo', history.canRedo);
  setEnabled('#clear', strokes.length + labels.length > 0);
}

function commit(change: Partial<Doc>) {
  history.commit({ ...history.present, ...change });
  refresh();
  persist();
}

function setTool(next: Tool) {
  tool = next;
  svg.dataset.tool = tool;
  renderer.setEraser(null);
  for (const button of document.querySelectorAll<HTMLElement>('[data-tool][aria-pressed]')) {
    button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
  }
}

// ---- 線の色 ----

const colorDialog = $<HTMLDialogElement>('#color-dialog');
const colorInput = $<HTMLInputElement>('#color-input');
/** これから引く線の色。開き直したときは、最後の線の色から続ける */
let color = history.present.strokes.at(-1)?.color ?? DEFAULT_COLOR;

function setColor(next: string) {
  color = next;
  colorInput.value = color;
  $<HTMLElement>('#color').style.setProperty('--color', color);
  let isSwatch = false;
  for (const button of colorDialog.querySelectorAll<HTMLElement>('[data-color]')) {
    const isCurrent = button.dataset.color === color;
    isSwatch ||= isCurrent;
    button.setAttribute('aria-pressed', String(isCurrent));
  }
  $('#color-other').classList.toggle('current', !isSwatch);
}

for (const button of colorDialog.querySelectorAll<HTMLElement>('[data-color]')) {
  button.style.setProperty('--color', button.dataset.color!);
  button.addEventListener('click', () => {
    setColor(button.dataset.color!);
    setTool('line');
    colorDialog.close();
  });
}
colorInput.addEventListener('input', () => {
  setColor(colorInput.value);
  setTool('line');
});

// ---- 設定 ----

const settingsDialog = $<HTMLDialogElement>('#settings-dialog');
const smoothInput = $<HTMLInputElement>('#smooth-joints');

const showSettings = () => (smoothInput.checked = loadSettings(localStore).smoothJoints);
smoothInput.addEventListener('change', () =>
  saveSettings(localStore, { smoothJoints: smoothInput.checked }),
);

// ---- 地図の保存 ----

const savedMaps = new SavedMaps(localStore);
const savedDialog = $<HTMLDialogElement>('#saved-dialog');
const savedName = $<HTMLInputElement>('#saved-name');
const savedStatus = $<HTMLElement>('#saved-status');
const askDialog = $<HTMLDialogElement>('#ask-dialog');
let onAnswer: ((answer: string) => void) | null = null;

function createButton(message: string, className = '') {
  const button = document.createElement('button');
  button.className = className;
  const text = document.createElement('span');
  text.append(...withReadings(message));
  button.append(text);
  // ふりがなが、読み上げで二重にならないようにする
  button.setAttribute('aria-label', message.replace(/\{(.+?)\|.+?\}/g, '$1'));
  return button;
}

/** 選んだ答えの value を渡す。「やめる」や Esc では何もしない */
function ask(
  title: string,
  detail: string,
  choices: { value: string; text: string; className?: string }[],
  answer: (value: string) => void,
) {
  onAnswer = answer;
  $('#ask-title').replaceChildren(...withReadings(title));
  $('#ask-detail').replaceChildren(...withReadings(detail));
  const cancel = createButton('やめる');
  cancel.autofocus = true;
  const buttons = choices.map(({ value, text, className }) => {
    const button = createButton(text, className);
    button.value = value;
    return button;
  });
  $('#ask-dialog .actions').replaceChildren(cancel, ...buttons);
  askDialog.showModal();
}

askDialog.addEventListener('submit', (event) => {
  const value = (event.submitter as HTMLButtonElement | null)?.value;
  if (value) onAnswer?.(value);
});

const isSameDoc = (a: Doc, b: Doc) =>
  JSON.stringify([a.strokes, a.labels]) === JSON.stringify([b.strokes, b.labels]);
const isBlank = ({ strokes, labels }: Doc) => strokes.length + labels.length === 0;

const savedDate = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'long', timeStyle: 'short' });

function createSavedItem(saved: SavedMap) {
  const item = document.createElement('li');
  const about = document.createElement('div');
  const name = document.createElement('strong');
  const date = document.createElement('time');
  name.textContent = saved.name;
  date.textContent = savedDate.format(saved.savedAt);
  about.append(name, date);
  const open = createButton('開く', 'primary');
  const remove = createButton('消す', 'danger');
  open.type = remove.type = 'button';
  open.addEventListener('click', () => requestOpen(saved));
  remove.addEventListener('click', () =>
    ask(
      `「${saved.name}」を消しますか？`,
      '消した地図は、元にもどせません。',
      [{ value: 'delete', text: '消す', className: 'danger' }],
      () => {
        savedMaps.remove(saved.key);
        // 空きができたので、保存できていなかった今の地図を保存し直す
        if (isUnsaved) persist();
        showSavedMaps();
      },
    ),
  );
  item.append(drawThumbnail(saved.doc), about, open, remove);
  return item;
}

function showSavedMaps() {
  const list = savedMaps.list();
  $('#saved-list').replaceChildren(...list.map(createSavedItem));
  $<HTMLElement>('#saved-empty').hidden = list.length > 0;
  setEnabled('#saved-add', !isBlank(history.present));
}

function saveCurrent(name: string) {
  const isSaved = savedMaps.add(name, history.present);
  savedStatus.replaceChildren(
    ...withReadings(
      isSaved
        ? '{保存|ほぞん}しました。'
        : '{保存|ほぞん}できませんでした。使わない地図を消してから、もう一度ためしてください。',
    ),
  );
  savedStatus.classList.toggle('error', !isSaved);
  showSavedMaps();
  // 一覧の下のほうで操作していると、上に出した知らせが見えない
  savedStatus.scrollIntoView({ block: 'nearest' });
  return isSaved;
}

function requestOpen({ name, doc }: SavedMap) {
  const open = () => {
    savedDialog.close();
    if (isSameDoc(doc, history.present)) return;
    // 1回の操作として記録し、「元にもどす」で開く前の地図にもどれるようにする
    commit(doc);
  };
  const isKept =
    isBlank(history.present) || savedMaps.list().some((m) => isSameDoc(m.doc, history.present));
  if (isKept) return open();
  ask(
    `「${name}」を開きますか？`,
    '今の地図は、まだ{保存|ほぞん}していません。',
    [
      { value: 'save', text: '{保存|ほぞん}してから開く', className: 'primary' },
      { value: 'open', text: '{保存|ほぞん}しないで開く', className: 'danger' },
    ],
    (answer) => {
      if (answer === 'open' || saveCurrent('')) open();
    },
  );
}

savedDialog.addEventListener('submit', (event) => {
  if ((event.submitter as HTMLButtonElement | null)?.value !== 'save') return;
  event.preventDefault();
  if (isBlank(history.present)) return;
  if (saveCurrent(cleanName(savedName.value))) savedName.value = '';
});

// ---- 国の名前 ----

const nameDialog = $<HTMLDialogElement>('#name-dialog');
const nameInput = $<HTMLInputElement>('#name-input');
const nameCount = $<HTMLElement>('#name-count');
let editing: Label | null = null;

function checkName() {
  const count = countChars(cleanName(nameInput.value));
  const isOver = count > MAX_NAME;
  nameCount.textContent = `${count} / ${MAX_NAME}文字`;
  nameCount.classList.toggle('over', isOver);
  nameInput.setCustomValidity(isOver ? `${MAX_NAME}文字までで書いてください` : '');
}

function openNameDialog(label: Label) {
  editing = label;
  nameInput.value = label.text;
  $<HTMLElement>('#name-delete').hidden = !label.text;
  checkName();
  nameDialog.showModal();
}

nameInput.addEventListener('input', checkName);
// close は少し遅れて届き、すぐ次の場所に触れると取りこぼすため、submit で受け取る
nameDialog.addEventListener('submit', (event) => {
  const choice = (event.submitter as HTMLButtonElement | null)?.value;
  const label = editing;
  editing = null;
  if (!label) return;
  const { labels } = history.present;
  // 入力中に別のタブで変わっていることがあるので、いまの地図から探し直す
  const current = labels.find((l) => l.id === label.id);
  const text = cleanName(nameInput.value);
  if (choice === 'delete') {
    if (current) commit({ labels: labels.filter((l) => l !== current) });
  } else if (choice === 'ok' && text && text !== label.text) {
    const changed = { ...(current ?? label), text };
    commit({
      labels: current ? labels.map((l) => (l === current ? changed : l)) : [...labels, changed],
    });
  }
});

// ---- 地図の上での操作 ----

interface Action {
  move(points: Point[]): void;
  end(): void;
  cancel(): void;
}

const round = ([x, y]: Point): Point => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
const isOnMap = ([x, y]: Point) => x >= 0 && x <= map.width && y >= 0 && y <= map.height;
const nothing: Action = { move() {}, end() {}, cancel() {} };

function drawLine(start: Point): Action {
  const first = toMap(view, size, start);
  if (!isOnMap(first)) return nothing;
  const points = [round(first)];
  let hasLeft = false;
  return {
    move(next) {
      for (const screen of next) {
        if (hasLeft) break;
        const point = toMap(view, size, screen);
        hasLeft = !isOnMap(point);
        // 地図の外へ出たら、線は端で終わりにする
        const last = points.at(-1)!;
        points.push(round(hasLeft ? exitPoint(last, point, map.width, map.height) : point));
      }
      renderer.setLive(points, color);
    },
    end() {
      renderer.setLive(null);
      if (pathLength(points) * view.scale < MIN_LINE) return;
      const smoothed = smooth(points, 1 / view.scale).map(round);
      const { strokes } = history.present;
      const added = { id: newId(), points: smoothed, color };
      commit({
        strokes: smoothInput.checked
          ? join(strokes, added, 1 / view.scale, map)
          : [...strokes, added],
      });
    },
    cancel: () => renderer.setLive(null),
  };
}

function eraseLine(start: Point): Action {
  let strokes: readonly Stroke[] = history.present.strokes;
  let last = start;
  const rub = (next: Point) => {
    strokes = erase(
      strokes,
      toMap(view, size, last),
      toMap(view, size, next),
      ERASER_RADIUS / view.scale,
    );
    last = next;
  };
  const show = () => {
    renderer.setEraser(last);
    renderer.setDoc({ ...history.present, strokes });
  };
  rub(start);
  show();
  return {
    move(points) {
      points.forEach(rub);
      show();
    },
    end() {
      renderer.setEraser(null);
      if (strokes !== history.present.strokes) commit({ strokes });
    },
    cancel() {
      renderer.setEraser(null);
      refresh();
    },
  };
}

function writeName(start: Point, target: EventTarget | null): Action {
  const id = renderer.labelAt(target);
  const label = history.present.labels.find((l) => l.id === id);
  const tapDistance = label ? TAP_DISTANCE : EMPTY_TAP_DISTANCE;
  let last = start;
  let isDrag = false;
  const moved = () => {
    // つかんだ場所と文字の中心のずれを保ったまま動かす
    const from = toMap(view, size, start);
    const to = toMap(view, size, last);
    const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));
    return history.present.labels.map((l) =>
      l === label
        ? {
            ...l,
            x: clamp(l.x + to[0] - from[0], map.width),
            y: clamp(l.y + to[1] - from[1], map.height),
          }
        : l,
    );
  };
  return {
    move(points) {
      last = points.at(-1)!;
      isDrag ||= Math.hypot(last[0] - start[0], last[1] - start[1]) > tapDistance;
      if (isDrag && label) renderer.setDoc({ ...history.present, labels: moved() });
    },
    end() {
      if (isDrag) {
        if (label) commit({ labels: moved() });
        return;
      }
      if (label) return openNameDialog(label);
      const at = toMap(view, size, start);
      if (!isOnMap(at)) return;
      const [x, y] = round(at);
      openNameDialog({ id: newId(), x, y, text: '' });
    },
    cancel: refresh,
  };
}

function moveMap(start: Point): Action {
  let last = start;
  return {
    move(points) {
      const next = points.at(-1)!;
      setView(panBy(view, size, map, [next[0] - last[0], next[1] - last[1]]));
      last = next;
    },
    end() {},
    cancel() {},
  };
}

const actions = { line: drawLine, erase: eraseLine, name: writeName, move: moveMap };
let action: Action | null = null;

const cancelAction = () => {
  action?.cancel();
  action = null;
};

const gestures = attachGestures(svg, {
  start(at, target) {
    action = actions[tool](at, target);
  },
  move: (points) => action?.move(points),
  end() {
    const finished = action;
    action = null;
    finished?.end();
  },
  cancel: cancelAction,
  pinch(from, to, factor) {
    const moved = panBy(view, size, map, [to[0] - from[0], to[1] - from[1]]);
    setView(zoomAt(moved, size, map, to, factor));
  },
});

svg.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    // 描いている途中に地図が動くと線がずれる
    if (action) return;
    const box = svg.getBoundingClientRect();
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33 : 1;
    // タッチパッドで2本指を広げる操作は、ctrlKey 付きの小さな値で届く
    const speed = event.ctrlKey ? 0.01 : 0.002;
    const factor = Math.exp(-Math.max(-200, Math.min(200, event.deltaY * unit)) * speed);
    setView(zoomAt(view, size, map, [event.clientX - box.left, event.clientY - box.top], factor));
  },
  { passive: false },
);

// マウスでは、押していないときも消しゴムの大きさを見せる
svg.addEventListener('pointermove', (event) => {
  if (tool !== 'erase' || event.pointerType !== 'mouse') return;
  const box = svg.getBoundingClientRect();
  renderer.setEraser([event.clientX - box.left, event.clientY - box.top]);
});
svg.addEventListener('pointerleave', () => renderer.setEraser(null));

// ---- ボタン ----

function onClick(selector: string, handler: () => void) {
  const button = $<HTMLButtonElement>(selector);
  // ボタンに触れてから離れるまでの間にペンで描いていたら、手のひらが当たったとみなす
  let pressedAt: number | null = null;
  button.addEventListener('pointerdown', () => {
    pressedAt = gestures.isPenActive ? null : gestures.penStrokes;
  });
  button.addEventListener('click', (event) => {
    if (button.getAttribute('aria-disabled') === 'true') return;
    // キーボードで押したときは detail が 0 で、pointerdown は届かない
    const isPalm = event.detail > 0 && pressedAt !== gestures.penStrokes;
    if (gestures.isPenActive || isPalm) return;
    // 別の指で描いている途中なら、その線はやめる
    cancelAction();
    handler();
  });
}

for (const name of Object.keys(actions) as Tool[]) {
  onClick(`button[data-tool="${name}"]`, () => setTool(name));
}
for (const name of Object.keys(map.regions) as Region[]) {
  onClick(`[data-region="${name}"]`, () => setView(fitBox(map.regions[name], size, map)));
}
onClick('#color', () => colorDialog.showModal());
onClick('#settings', () => settingsDialog.showModal());
onClick('#saved', () => {
  savedStatus.replaceChildren();
  showSavedMaps();
  savedDialog.showModal();
});
const zoomCenter = (factor: number) =>
  setView(zoomAt(view, size, map, [size.width / 2, size.height / 2], factor));
onClick('#zoom-in', () => zoomCenter(1.5));
onClick('#zoom-out', () => zoomCenter(1 / 1.5));

function travel(direction: 'undo' | 'redo') {
  history[direction]();
  refresh();
  persist();
}
onClick('#undo', () => travel('undo'));
onClick('#redo', () => travel('redo'));
onClick('#print', () => window.print());

const clearDialog = $<HTMLDialogElement>('#clear-dialog');
onClick('#clear', () => clearDialog.showModal());
clearDialog.addEventListener('submit', (event) => {
  if ((event.submitter as HTMLButtonElement | null)?.value === 'clear') commit(EMPTY);
});

// 別のタブや「戻る」で開いた画面が保存した地図に合わせ、古い内容で上書きしないようにする
function syncWithStore() {
  const { strokes, labels } = history.present;
  const found = maps.check();
  if (found.kind === 'lost') {
    // 画面には地図があるのに保存データがない。閉じると消えてしまうので保存し直す
    if (strokes.length + labels.length > 0) persist();
    return;
  }
  if (found.kind === 'same') return;
  const isSameMap = JSON.stringify(found.doc) === JSON.stringify({ strokes, labels });
  if (isUnsaved && !isSameMap) {
    // 保存できていない内容は、ここにしかないので置きかえない
    showNotice(
      '{別|べつ}の画面で地図が{変|か}わりました。この画面の地図は{保存|ほぞん}できていません。ページをとじると、この画面でかいたものが消えます。',
      true,
    );
    return;
  }
  maps.accept();
  isUnsaved = false;
  if (isSameMap) return;
  cancelAction();
  // 1回の操作として記録し、置きかわる前の地図に「元にもどす」でもどれるようにする
  history.commit(found.doc);
  refresh();
}

window.addEventListener('storage', (event) => {
  if (event.key === SETTINGS_KEY) showSettings();
  if (savedDialog.open && (event.key === null || event.key.startsWith(SAVED_PREFIX))) showSavedMaps();
  // key が null のときは、保存場所がまるごと消された
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  // 別のタブが控えを移す間、一瞬だけ消えて見えることがある。少し待ち、消えたままかを見る
  if (event.newValue === null) setTimeout(syncWithStore, 300);
  else syncWithStore();
});
// 「戻る」で残っていた画面や、かくれていた画面には storage の知らせが届かないことがある
window.addEventListener('pageshow', (event) => {
  if (event.persisted) syncWithStore();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') syncWithStore();
});

setTool('line');
setColor(color);
showSettings();
refresh();
