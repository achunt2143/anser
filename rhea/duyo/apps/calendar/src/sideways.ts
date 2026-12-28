import { useEffect, useLayoutEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

/** So far a finger goes before it means sideways, and so fast, in pixels a millisecond, that it means the whole page. */
const BEGINS = 10;
const FLICK = 0.4;
const SETTLE_MS = 220;

/**
 * Something wide that follows the finger sideways and comes to rest on a step: a month, or a day. It is moved by the
 * custom property `--way`; `moved` is told how many steps it went, and is then drawn from there.
 */
export function useSideways({ steps, page, key, moved }: { steps: number; page: number; key: unknown; moved: (steps: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const finger = useRef<{ id: number; x: number; y: number; way: number; at: number; speed: number; goes: boolean } | null>(null);
  const resting = useRef<{ timer: ReturnType<typeof setTimeout>; finish: () => void } | null>(null);
  const went = useRef(false);

  const place = (way: number, smooth: boolean) => {
    const own = box.current;
    if (!own) return;
    own.toggleAttribute('data-smooth', smooth);
    own.style.setProperty('--way', `${way}px`);
  };
  /** Where it was going it is now. */
  const finish = () => {
    const now = resting.current;
    resting.current = null;
    if (!now) return;
    clearTimeout(now.timer);
    now.finish();
  };
  useLayoutEffect(() => place(0, false), [key]);
  useEffect(() => () => clearTimeout(resting.current?.timer), []);

  const down = (event: PointerEvent) => {
    went.current = false;
    if (finger.current) return;
    finish();
    finger.current = { id: event.pointerId, x: event.clientX, y: event.clientY, way: 0, at: event.timeStamp, speed: 0, goes: false };
  };
  const move = (event: PointerEvent) => {
    const now = finger.current;
    if (!now || now.id !== event.pointerId) return;
    const way = event.clientX - now.x;
    if (!now.goes) {
      if (Math.abs(way) < BEGINS || Math.abs(way) < Math.abs(event.clientY - now.y)) return;
      now.goes = went.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const time = Math.max(1, event.timeStamp - now.at);
    now.speed = 0.6 * ((way - now.way) / time) + 0.4 * now.speed;
    Object.assign(now, { way, at: event.timeStamp });
    place(way, false);
  };
  const up = (event: PointerEvent) => {
    const now = finger.current;
    if (!now || now.id !== event.pointerId) return;
    finger.current = null;
    if (!now.goes) return;
    const step = (box.current?.clientWidth ?? 0) / steps;
    const resting_ = event.timeStamp - now.at > 80 || event.type === 'pointercancel';
    const flick = !resting_ && Math.abs(now.speed) > FLICK ? -Math.sign(now.speed) * page : 0;
    const nearest = step ? Math.round(-now.way / step) : 0;
    const to = Math.max(-page, Math.min(page, flick || nearest));
    go(to, step);
  };
  /** Slides that many steps on by itself, as from a key. */
  const go = (to: number, step = (box.current?.clientWidth ?? 0) / steps) => {
    place(-to * step, true);
    if (to) resting.current = { timer: setTimeout(finish, SETTLE_MS), finish: () => moved(to) };
  };
  /** The tap that ends a move is none. */
  const click = (event: MouseEvent) => {
    if (!went.current) return;
    went.current = false;
    event.preventDefault();
    event.stopPropagation();
  };
  return { box, go, handlers: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up, onClickCapture: click } };
}
