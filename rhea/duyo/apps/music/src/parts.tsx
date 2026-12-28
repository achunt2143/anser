/** @jsxRuntime automatic @jsxImportSource react */
import { lengthText } from '#kit/media/library.js';
import { Arrow } from '#kit/media/film.js';
import { Small } from '#kit/media/shelf.js';
import { adapt, createPack } from '@duyojs/duyo/react';
import { Glyph } from '@duyojs/rhea';
import { useRef, useState, type PointerEvent } from 'react';

interface DiscProps {
  cover: Blob | null;
  at: number;
  length: number;
  onSeek: (at: number) => void;
}

const R = 118;
const ROUND = 2 * Math.PI * R;

/** Where on the ring a finger is: 0 at its top, 1 once around. */
export const share = (x: number, y: number): number => ((Math.atan2(x, -y) / (2 * Math.PI)) + 1) % 1;

/** The cover, round, with the way through the song around it. The ring is turned with a finger. */
function Disc({ cover, at, length, onSeek }: DiscProps) {
  const element = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<number | null>(null);
  const part = held ?? (length ? Math.min(1, at / length) : 0);
  const angle = part * 2 * Math.PI;
  const where = (event: PointerEvent) => {
    const box = element.current!.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2];
    return { share: share(x, y), far: Math.hypot(x, y) / (box.width / 2 || 1) };
  };
  return (
    <div
      ref={element}
      className="music-disc"
      role="slider"
      tabIndex={0}
      aria-label="Position"
      aria-valuemin={0}
      aria-valuemax={Math.round(length)}
      aria-valuenow={Math.round(part * length)}
      aria-valuetext={`${lengthText(part * length)} of ${lengthText(length)}`}
      onPointerDown={(event) => {
        const { share: now, far } = where(event);
        if (far < 0.78 || far > 1.12 || !length) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setHeld(now);
      }}
      onPointerMove={(event) => {
        if (held === null) return;
        const now = where(event).share;
        // Not over the top: from the end to the beginning is no small step.
        if (Math.abs(now - held) < 0.5) setHeld(now);
      }}
      onPointerUp={() => {
        if (held !== null) onSeek(held * length);
        setHeld(null);
      }}
      onPointerCancel={() => setHeld(null)}
      onKeyDown={({ key }) => {
        const by = key === 'ArrowRight' || key === 'ArrowUp' ? 5 : key === 'ArrowLeft' || key === 'ArrowDown' ? -5 : 0;
        if (by) onSeek(at + by);
      }}
    >
      <span className="music-cover">
        <Small of={cover} icon="note" size={96} />
      </span>
      <svg viewBox="-130 -130 260 260" aria-hidden="true">
        <circle r={R} fill="none" stroke="var(--rh-fill)" strokeWidth="6" />
        <circle r={R} fill="none" stroke="var(--rh-accent)" strokeWidth="6" strokeDasharray={`${part * ROUND} ${ROUND}`} transform="rotate(-90)" />
        <circle cx={R * Math.sin(angle)} cy={-R * Math.cos(angle)} r="10" fill="#fff" />
      </svg>
    </div>
  );
}

/** One to five of them. The same one again takes them away. */
function Stars({ value, onRate }: { value: number; onRate: (value: number) => void }) {
  return (
    <div className="music-stars" role="group" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((star) => (
        <button key={star} type="button" aria-label={`${star} of 5 stars`} aria-pressed={star <= value} onClick={() => onRate(star === value ? 0 : star)}>
          <Glyph name={star <= value ? 'star-on' : 'star'} size={24} />
        </button>
      ))}
    </div>
  );
}

export const musicPack = createPack('music', [
  adapt({
    name: 'Music.Disc',
    component: Disc,
    published: { cover: null, at: 0, length: 0 },
    events: { onSeek: '' },
    props: (node) => ({ cover: node.cover, at: node.at, length: node.length, onSeek: (value: number) => node.doSeek({ value }) }),
  }),
  adapt({
    name: 'Music.Stars',
    component: Stars,
    published: { value: 0 },
    events: { onRate: '' },
    props: (node) => ({ value: node.value, onRate: (value: number) => node.doRate({ value }) }),
  }),
  adapt({
    name: 'Music.Arrow',
    component: Arrow,
    published: { icon: '', label: '', tone: '', way: 1, player: null },
    props: (node) => ({
      icon: node.icon,
      label: node.label,
      tone: node.tone,
      onJump: () => (node.way > 0 ? node.player?.next() : node.player?.previous()),
      onHold: () => node.player?.run(node.way) ?? (() => {}),
    }),
  }),
]);
