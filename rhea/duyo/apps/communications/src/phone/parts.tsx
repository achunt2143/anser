/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';
import { Glyph } from '@duyojs/duyo/rhea';
import { useRef, useState, type PointerEvent } from 'react';

interface LineProps {
  name: string;
  detail: string;
  status: string;
  /** The voice that is heard now; the others wait. */
  active: boolean;
  /** What a tap does, for one that can be tapped. */
  does: string;
  onChosen: () => void;
}

/** One call: who, on which number, and for how long. */
function CallLine({ name, detail, status, active, does, onChosen }: LineProps) {
  const size = Math.max(24, Math.min(40, Math.floor(560 / Math.max(1, name.length))));
  const inside = (
    <>
      <b style={{ fontSize: size }}>{name}</b>
      {detail && <small>{detail}</small>}
      <span role="status">{status}</span>
    </>
  );
  return does ? (
    <button type="button" className="line" data-active={active || undefined} aria-label={`${does}: ${name}, ${status}`} onClick={onChosen}>
      {inside}
    </button>
  ) : (
    <div className="line" data-active={active || undefined}>
      {inside}
    </div>
  );
}

interface ToolProps {
  icon: string;
  label: string;
  on: boolean;
  off: boolean;
  onUsed: () => void;
}

/** A round button with its name under it, which can stay pressed. */
function Tool({ icon, label, on, off, onUsed }: ToolProps) {
  return (
    <button type="button" className="tool" aria-pressed={on} disabled={off} onClick={onUsed}>
      <i>
        <Glyph name={icon} size={28} />
      </i>
      {label}
    </button>
  );
}

interface SlideProps {
  onAnswer: () => void;
  onDecline: () => void;
}

/** So near to an end counts as there. */
const THERE = 0.8;

/** For a phone that is locked, maybe in a pocket: the handle has to be drawn to one of the two ends. */
function Slide({ onAnswer, onDecline }: SlideProps) {
  const track = useRef<HTMLDivElement>(null);
  const from = useRef<number | null>(null);
  const [at, setAt] = useState(0);
  const move = (event: PointerEvent) => {
    if (from.current === null) return;
    const way = (track.current!.getBoundingClientRect().width - 64) / 2;
    setAt(Math.max(-1, Math.min(1, (event.clientX - from.current) / Math.max(1, way))));
  };
  const drop = () => {
    if (from.current === null) return;
    from.current = null;
    setAt(0);
    if (at >= THERE) onAnswer();
    else if (at <= -THERE) onDecline();
  };
  const key = (does: () => void) => (event: { detail: number }) => event.detail === 0 && does();
  return (
    <div className="slide" ref={track} data-near={at >= THERE ? 'answer' : at <= -THERE ? 'decline' : undefined}>
      {/* A finger draws; a keyboard and a screen reader press. */}
      <button type="button" className="slide-end" data-tone="danger" aria-label="Decline" onClick={key(onDecline)}>
        <Glyph name="end-call" size={30} />
      </button>
      <span
        className="slide-handle"
        style={{ left: `calc(50% + ${at} * (50% - 32px))`, transition: from.current === null ? undefined : 'none' }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          from.current = event.clientX;
        }}
        onPointerMove={move}
        onPointerUp={drop}
        onPointerCancel={() => {
          from.current = null;
          setAt(0);
        }}
      >
        <Glyph name="back" size={20} />
        <Glyph name="next" size={20} />
      </span>
      <button type="button" className="slide-end" data-tone="primary" aria-label="Answer" onClick={key(onAnswer)}>
        <Glyph name="phone" size={30} />
      </button>
    </div>
  );
}

export const callsPack = createPack('phone-calls', [
  adapt({
    name: 'Phone.Line',
    component: CallLine,
    published: { caller: '', detail: '', status: '', active: true, does: '' },
    events: { onChosen: '' },
    props: (node) => ({ name: node.caller, detail: node.detail, status: node.status, active: node.active, does: node.does, onChosen: () => node.doChosen({}) }),
  }),
  adapt({
    name: 'Phone.Tool',
    component: Tool,
    published: { icon: '', label: '', on: false, off: false },
    events: { onUsed: '' },
    props: (node) => ({ icon: node.icon, label: node.label, on: node.on, off: node.off, onUsed: () => node.doUsed({}) }),
  }),
  adapt({
    name: 'Phone.Slide',
    component: Slide,
    published: {},
    events: { onAnswer: '', onDecline: '' },
    props: (node) => ({ onAnswer: () => node.doAnswer({}), onDecline: () => node.doDecline({}) }),
  }),
]);
