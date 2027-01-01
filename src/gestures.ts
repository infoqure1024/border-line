import type { Point } from './model';

export interface GestureHandlers {
  start(at: Point, target: EventTarget | null): void;
  /** 前回の通知から今までに通った点をすべて渡す */
  move(points: Point[]): void;
  end(): void;
  cancel(): void;
  /** 2本指の操作。中心が from から to へ動き、間隔が factor 倍になった */
  pinch(from: Point, to: Point, factor: number): void;
}

/** 指・ペン・マウスの動きを「1本での操作」と「2本指での操作」に分ける */
export function attachGestures(svg: SVGSVGElement, handlers: GestureHandlers) {
  const touches = new Map<number, Point>();
  let active: { id: number; isPen: boolean } | null = null;
  let penStrokes = 0;

  const position = (event: PointerEvent): Point => {
    const box = svg.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };

  const cancelActive = () => {
    if (!active) return;
    active = null;
    handlers.cancel();
  };

  const pair = () => {
    const [a, b] = [...touches.values()] as [Point, Point];
    return {
      center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Point,
      gap: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])),
    };
  };

  svg.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const isTouch = event.pointerType === 'touch';
    // ペンで描いている間に触れた手のひらは無視する
    if (isTouch && active?.isPen) return;
    if (isTouch) {
      // ほかに触れている指はない。離した知らせが届かなかった指が残っていたら忘れる
      if (event.isPrimary) touches.clear();
      if (touches.size === 2) return;
      touches.set(event.pointerId, position(event));
    } else {
      // 手のひらが先に触れていても、ペンやマウスを優先する
      touches.clear();
    }
    try {
      svg.setPointerCapture(event.pointerId);
    } catch {
      // すでに離れたポインターは捕まえられない。描く操作には影響しない
    }
    cancelActive();
    if (touches.size === 2) return;
    active = { id: event.pointerId, isPen: event.pointerType === 'pen' };
    if (active.isPen) penStrokes++;
    handlers.start(position(event), event.target);
  });

  svg.addEventListener('pointermove', (event) => {
    if (touches.size === 2 && touches.has(event.pointerId)) {
      const before = pair();
      touches.set(event.pointerId, position(event));
      const after = pair();
      handlers.pinch(before.center, after.center, after.gap / before.gap);
      return;
    }
    if (active?.id !== event.pointerId) return;
    if (touches.has(event.pointerId)) touches.set(event.pointerId, position(event));
    const events = event.getCoalescedEvents?.() ?? [];
    handlers.move((events.length ? events : [event]).map(position));
  });

  const finish = (event: PointerEvent, completed: boolean) => {
    touches.delete(event.pointerId);
    if (active?.id !== event.pointerId) return;
    active = null;
    if (completed) handlers.end();
    else handlers.cancel();
  };
  svg.addEventListener('pointerup', (event) => finish(event, true));
  svg.addEventListener('pointercancel', (event) => finish(event, false));
  // 離した知らせが届かなくても、描いている途中のままにしない
  svg.addEventListener('lostpointercapture', (event) => finish(event, true));

  // iPad の手書き文字入力（スクリブル）が、ペンの線を横取りしないようにする
  svg.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
  // 指を離した後に届くクリックが、開いたばかりの入力画面のボタンを押さないようにする
  svg.addEventListener('touchend', (event) => event.preventDefault(), { passive: false });

  return {
    /** ペンで描いている途中か */
    get isPenActive() {
      return active?.isPen ?? false;
    },
    /** これまでにペンで描き始めた回数 */
    get penStrokes() {
      return penStrokes;
    },
  };
}
