/** @jsxRuntime automatic @jsxImportSource react */
import { Glyph } from '@duyojs/duyo/rhea';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';

import { around, closest, fit, inside, WHOLE, type Size, type Zoom } from './zoom.js';

export interface FrameItem {
  id: string;
  label: string;
  /** Its size and a small one of it, to show until the picture itself is there. */
  width: number;
  height: number;
  small: Blob | null;
  video?: boolean;
}

export interface FramesProps {
  items: FrameItem[];
  index: number;
  load: (id: string) => Promise<Blob>;
  onChange: (index: number) => void;
  onTap: () => void;
  onPlay: (id: string) => void;
  onFailed: (id: string) => void;
}

const url = (of: Blob | null | undefined) => (of ? URL.createObjectURL(of) : '');

function Frame({ item, size, near, load, onPlay, onFailed }: { item: FrameItem; size: Size; near: boolean } & Pick<FramesProps, 'load' | 'onPlay' | 'onFailed'>) {
  const [small, setSmall] = useState('');
  const [whole, setWhole] = useState('');
  useEffect(() => {
    const made = url(item.small);
    setSmall(made);
    return () => URL.revokeObjectURL(made);
  }, [item.small]);
  useEffect(() => {
    if (item.video) return;
    let made = '';
    let over = false;
    load(item.id).then(
      (blob) => !over && setWhole((made = url(blob))),
      () => !over && onFailed(item.id),
    );
    return () => {
      over = true;
      URL.revokeObjectURL(made);
      setWhole('');
    };
  }, [item.id, item.video]);
  const at = fit(item, size);
  const style = { width: at.width, height: at.height };
  return (
    <>
      {small && <img src={small} alt="" style={style} draggable={false} />}
      {whole && <img src={whole} alt={item.label} style={style} draggable={false} decoding="async" onError={() => onFailed(item.id)} />}
      {item.video && near && (
        <button type="button" className="kit-play" aria-label={`Play ${item.label}`} onPointerDown={(event) => event.stopPropagation()} onClick={() => onPlay(item.id)}>
          <Glyph name="play" size={34} />
        </button>
      )}
    </>
  );
}

/** Pictures one after the other over the whole screen: swiped along, and drawn larger with two fingers or two taps. */
export function Frames({ items, index, load, onChange, onTap, onPlay, onFailed }: FramesProps) {
  const element = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const shown = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ width: 360, height: 640 });
  const now = useRef<Zoom>(WHOLE);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const move = useRef({ way: 0, speed: 0, time: 0, moved: false, down: 0 });
  const tapped = useRef<{ time: number; timer: ReturnType<typeof setTimeout> | undefined }>({ time: 0, timer: undefined });
  const item = items[index];
  const fitted = item ? fit(item, size) : size;

  useLayoutEffect(() => {
    const own = element.current!;
    const measure = () => own.clientWidth && setSize({ width: own.clientWidth, height: own.clientHeight });
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  useEffect(() => () => clearTimeout(tapped.current.timer), []);

  const place = (way: number, smooth: boolean) => {
    const style = track.current?.style;
    if (!style) return;
    style.transition = smooth ? 'transform .25s cubic-bezier(.2, 0, 0, 1)' : 'none';
    style.transform = `translateX(${way - index * (size.width + 16)}px)`;
  };
  const zoom = (to: Zoom, smooth = false) => {
    now.current = to;
    const style = shown.current?.style;
    if (!style) return;
    style.transition = smooth ? 'transform .25s cubic-bezier(.2, 0, 0, 1)' : 'none';
    style.transform = to.scale === 1 ? '' : `translate(${to.x}px, ${to.y}px) scale(${to.scale})`;
  };
  // Another picture is there: from its own beginning.
  useLayoutEffect(() => {
    zoom(WHOLE);
    place(0, move.current.moved);
    move.current.moved = false;
  }, [index, size, item?.id]);

  const from = (event: { clientX: number; clientY: number }) => {
    const box = element.current!.getBoundingClientRect();
    return { x: event.clientX - box.left - size.width / 2, y: event.clientY - box.top - size.height / 2 };
  };
  const down = (event: PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, from(event));
    if (fingers.current.size === 1) move.current = { way: 0, speed: 0, time: event.timeStamp, moved: false, down: event.timeStamp };
  };
  const drag = (event: PointerEvent) => {
    const before = fingers.current.get(event.pointerId);
    if (!before || !item) return;
    const at = from(event);
    const other = [...fingers.current].find(([id]) => id !== event.pointerId)?.[1];
    fingers.current.set(event.pointerId, at);
    const by = { x: at.x - before.x, y: at.y - before.y };
    if (other) {
      move.current.moved = true;
      if (item.video) return;
      const far = (a: { x: number; y: number }) => Math.hypot(a.x - other.x, a.y - other.y) || 1;
      const scale = Math.min(closest(item, fitted), Math.max(1, now.current.scale * (far(at) / far(before))));
      const middle = { x: (at.x + other.x) / 2, y: (at.y + other.y) / 2 };
      const next = around(now.current, scale, middle);
      zoom(inside({ ...next, x: next.x + by.x / 2, y: next.y + by.y / 2 }, fitted, size));
      return;
    }
    const moving = move.current;
    // What the picture cannot go any further goes into the way to the next one.
    const wanted = { ...now.current, x: now.current.x + (moving.way ? 0 : by.x), y: now.current.y + by.y };
    const next = inside(wanted, fitted, size);
    const rest = moving.way ? by.x : wanted.x - next.x;
    if (now.current.scale > 1) zoom(next);
    const way = moving.way + rest;
    // Back over the middle it is the picture's turn again.
    moving.way = Math.sign(way) === -Math.sign(moving.way) && moving.way ? 0 : way;
    if (Math.abs(moving.way) > 8 || now.current.scale > 1) moving.moved ||= Math.hypot(moving.way, by.x, by.y) > 3;
    const passed = event.timeStamp - moving.time;
    if (passed > 0) moving.speed = 0.6 * moving.speed + 0.4 * (by.x / passed);
    moving.time = event.timeStamp;
    const edge = (moving.way > 0 && index === 0) || (moving.way < 0 && index === items.length - 1);
    place(edge ? moving.way / 3 : moving.way, false);
  };
  const up = (event: PointerEvent) => {
    if (!fingers.current.delete(event.pointerId) || fingers.current.size) return;
    const { way, speed, moved, down: began } = move.current;
    const step = Math.abs(way) > size.width / 3 || (Math.abs(way) > 20 && Math.abs(speed) > 0.35 && Math.sign(speed) === Math.sign(way)) ? -Math.sign(way) : 0;
    if (step && items[index + step]) {
      move.current.moved = true; // slides on from where it is
      return onChange(index + step);
    }
    place(0, true);
    if (event.type === 'pointercancel' || moved || event.timeStamp - began > 500) return;
    // One tap is only one when no second follows.
    const last = tapped.current;
    clearTimeout(last.timer);
    if (event.timeStamp - last.time < 300 && !item?.video) {
      last.time = 0;
      const to = now.current.scale > 1 ? WHOLE : inside(around(now.current, 2.5, from(event)), fitted, size);
      return zoom(to, true);
    }
    last.time = event.timeStamp;
    last.timer = setTimeout(onTap, item?.video ? 0 : 300);
  };

  return (
    <div
      ref={element}
      className="kit-frames"
      tabIndex={0}
      onPointerDown={down}
      onPointerMove={drag}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={({ key }) => {
        const to = index + (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0);
        if (to !== index && items[to]) onChange(to);
      }}
    >
      <div ref={track} className="kit-track" style={{ transform: `translateX(${-index * (size.width + 16)}px)` }}>
        {items.slice(Math.max(0, index - 1), index + 2).map((one) => {
          const at = items.indexOf(one);
          return (
            <div key={one.id} className="kit-frame" aria-hidden={at !== index} style={{ transform: `translateX(${at * (size.width + 16)}px)` }}>
              <div ref={at === index ? shown : undefined}>
                <Frame item={one} size={size} near={at === index} load={load} onPlay={onPlay} onFailed={onFailed} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
