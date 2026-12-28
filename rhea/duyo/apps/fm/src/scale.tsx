/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

/** Pixels from one tenth of a megahertz to the next. */
const STEP = 14;

interface Props {
  value: number;
  lower: number;
  upper: number;
  /** While it is dragged, and when it is let go. */
  onMove: (value: number) => void;
  onLetGo: (value: number) => void;
}

/** The scale, which is dragged under the needle. */
function Scale({ value, lower, upper, onMove, onLetGo }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);
  const [held, setHeld] = useState<number | null>(null);
  const drag = useRef({ x: 0, at: 0, speed: 0, time: 0 });
  useEffect(() => {
    const measure = () => setWidth(element.current?.clientWidth || 360);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const inside = (at: number) => Math.min(upper, Math.max(lower, at));
  const down = (event: PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, at: value, speed: 0, time: event.timeStamp };
    setHeld(value);
  };
  const move = (event: PointerEvent) => {
    if (held === null) return;
    const before = drag.current;
    const way = before.x - event.clientX;
    const at = inside(before.at + way / STEP / 10);
    drag.current = { x: event.clientX, at, speed: way / Math.max(1, event.timeStamp - before.time), time: event.timeStamp };
    setHeld(at);
    onMove(at);
  };
  const up = () => {
    if (held === null) return;
    const { at, speed } = drag.current;
    setHeld(null);
    // A flick carries on a little.
    onLetGo(inside(Math.abs(speed) > 0.1 ? at + Math.sign(speed) * Math.min(Math.abs(speed) * 3, 3) : at));
  };
  const key = (event: KeyboardEvent) => {
    const way = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
    if (way) onLetGo(inside(value + way / 10));
  };

  const at = held ?? value;
  const middle = width / 2;
  const reach = Math.ceil(middle / STEP) + 12;
  const first = Math.max(Math.round(lower * 10), Math.round(at * 10) - reach);
  const last = Math.min(Math.round(upper * 10), Math.round(at * 10) + reach);
  const lines = [];
  for (let tenth = first; tenth <= last; tenth++) {
    const x = middle + (tenth - at * 10) * STEP;
    const whole = tenth % 10 === 0;
    lines.push(<path key={tenth} d={`M${x} 0V${whole ? 34 : tenth % 5 ? 14 : 22}`} data-whole={whole || undefined} />);
    if (whole) {
      lines.push(
        <text key={`n${tenth}`} x={x} y={74}>
          {tenth / 10}
        </text>,
      );
    }
  }
  return (
    <div
      ref={element}
      className="fm-scale"
      role="slider"
      tabIndex={0}
      aria-label="Frequency"
      aria-valuemin={lower}
      aria-valuemax={upper}
      aria-valuenow={value}
      aria-valuetext={`${value.toFixed(1)} megahertz`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
    >
      <svg width={width} height={96}>
        {lines}
      </svg>
      <span className="fm-needle" />
    </div>
  );
}

export const fmPack = createPack('fm', [
  adapt({
    name: 'Fm.Scale',
    component: Scale,
    published: { value: 87.5, lower: 87.5, upper: 108 },
    events: { onTuning: '', onTune: '' },
    props: (node) => ({
      value: node.value,
      lower: node.lower,
      upper: node.upper,
      onMove: (value: number) => node.doTuning({ value }),
      onLetGo: (value: number) => node.doTune({ value }),
    }),
  }),
]);
