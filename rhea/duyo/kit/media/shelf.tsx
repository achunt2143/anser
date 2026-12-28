/** @jsxRuntime automatic @jsxImportSource react */
import { Glyph } from '@duyojs/duyo/rhea';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

/** One picture, song or video on it. */
export interface ShelfItem {
  id: string;
  title?: string;
  detail?: string;
  /** What it is called where it has no title. */
  label?: string;
  picture?: Blob | string | null;
  /** The glyph where it has no picture, and the one in its corner. */
  icon?: string;
  mark?: string;
  /** A number in the place of the picture. */
  lead?: string;
  /** Few letters at its end, such as how long it is. */
  value?: string;
  /** Not seen yet. */
  fresh?: boolean;
  chosen?: boolean;
  /** It is the one that plays. */
  current?: boolean;
}
export interface ShelfPart {
  id: string;
  title: string;
  items: ShelfItem[];
}

export interface ShelfProps {
  parts: ShelfPart[];
  /** 0: rows with words. Otherwise pictures side by side, as many as this. */
  columns: number;
  /** `wide` pictures for videos. */
  shape: 'square' | 'wide' | 'round';
  /** Several of them are being chosen: a tap ticks one. */
  choosing: boolean;
  onChoose: (id: string) => void;
  onHold: (id: string) => void;
}

const HEAD = 36;
const GAP = 2;
/** What is drawn beyond the edges of the screen, so that nothing is empty while it moves. */
const BEYOND = 900;
const STEP = 300;

/** A small picture. Its address lives as long as it is shown. */
export function Small({ of, icon, size = 28 }: { of: Blob | string | null | undefined; icon?: string; size?: number }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!(of instanceof Blob)) return setUrl(of ?? '');
    const made = URL.createObjectURL(of);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [of]);
  return url ? <img src={url} alt="" draggable={false} decoding="async" /> : <Glyph name={of ? '' : (icon ?? '')} size={size} />;
}

function Entry({ item, choosing, shape, onChoose, onHold }: { item: ShelfItem } & Pick<ShelfProps, 'choosing' | 'shape' | 'onChoose' | 'onHold'>) {
  return (
    <button
      type="button"
      className="kit-entry"
      data-id={item.id}
      data-shape={shape}
      data-current={item.current ? '' : undefined}
      aria-label={item.title ? undefined : item.label}
      aria-pressed={choosing ? !!item.chosen : undefined}
      onClick={() => onChoose(item.id)}
      onContextMenu={(event) => {
        event.preventDefault();
        onHold(item.id);
      }}
    >
      {item.lead !== undefined ? (
        <span className="kit-entry-lead">{item.lead}</span>
      ) : (
        <span className="kit-entry-picture">
          <Small of={item.picture} icon={item.icon} />
          {item.mark && (
            <span className="kit-entry-mark">
              <Glyph name={item.mark} size={16} />
            </span>
          )}
        </span>
      )}
      {item.title !== undefined && (
        <span className="kit-entry-text">
          <span className="rhea-item-title">{item.title}</span>
          {item.detail && <span className="rhea-item-detail">{item.detail}</span>}
        </span>
      )}
      {item.fresh && <span className="kit-entry-fresh" role="img" aria-label="New" />}
      {item.value && <span className="rhea-item-value">{item.value}</span>}
      {choosing && <span className="kit-entry-tick">{item.chosen && <Glyph name="tick" size={18} stroke={3} />}</span>}
    </button>
  );
}

interface Line {
  key: string;
  top: number;
  height: number;
  title?: string;
  items?: ShelfItem[];
}

/** Puts titles and rows under one another. */
export function lines(parts: ShelfPart[], columns: number, tile: number, row: number): { lines: Line[]; height: number } {
  const all: Line[] = [];
  let top = 0;
  const put = (line: Omit<Line, 'top'>) => {
    all.push({ ...line, top });
    top += line.height;
  };
  for (const { id, title, items } of parts) {
    if (title) put({ key: `title ${id}`, height: HEAD, title });
    const across = columns || 1;
    for (let at = 0; at < items.length; at += across) put({ key: `${id} ${items[at]!.id}`, height: columns ? tile + GAP : row, items: items.slice(at, at + across) });
  }
  return { lines: all, height: top };
}

/**
 * Many pictures, songs or videos, of which only those near the screen are drawn: a phone with thousands of photos has no
 * room for all of them at once.
 */
export function Shelf(props: ShelfProps) {
  const { parts, columns, shape, choosing } = props;
  const element = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 360, height: 0, from: 0 });
  useLayoutEffect(() => {
    const own = element.current!;
    const page = own.closest<HTMLElement>('.rhea-page') ?? document.documentElement;
    const measure = () => {
      const from = Math.max(0, Math.floor((page.getBoundingClientRect().top - own.getBoundingClientRect().top) / STEP) * STEP);
      const next = { width: own.clientWidth || 360, height: page.clientHeight, from };
      setRoom((old) => (old.width === next.width && old.height === next.height && old.from === next.from ? old : next));
    };
    measure();
    page.addEventListener('scroll', measure, { passive: true });
    // A tab that was hidden has its size only when it is shown.
    const watcher = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watcher?.observe(own);
    watcher?.observe(page);
    return () => {
      page.removeEventListener('scroll', measure);
      watcher?.disconnect();
    };
  }, []);

  const words = columns > 0 && parts.some(({ items }) => items.some(({ title }) => title !== undefined));
  // Held upright there are as many side by side as said; turned, as many more as there is room for.
  const across = columns && Math.max(columns, Math.round((room.width / 360) * columns));
  const tile = across ? Math.floor((room.width - GAP * (across - 1)) / across) + (words ? 52 : 0) : 0;
  const all = useMemo(() => lines(parts, across, tile, shape === 'wide' ? 97 : 69), [parts, across, tile, shape]);
  // Where nothing has a size, in a test, the first hundred lines are drawn.
  const shown = room.height ? all.lines.filter(({ top, height }) => top + height > room.from - BEYOND && top < room.from + STEP + room.height + BEYOND) : all.lines.slice(0, 100);
  return (
    <div ref={element} className="kit-shelf" data-columns={across || undefined} style={{ height: all.height }}>
      {shown.map(({ key, top, height, title, items }) =>
        items ? (
          <div key={key} className="kit-line" style={{ top, height: across ? height - GAP : height, ...(across ? { gridTemplateColumns: `repeat(${across}, 1fr)` } : {}) }}>
            {items.map((item) => (
              <Entry key={item.id} item={item} choosing={choosing} shape={shape} onChoose={props.onChoose} onHold={props.onHold} />
            ))}
          </div>
        ) : (
          <div key={key} className="rhea-subheader kit-shelf-title" role="heading" aria-level={2} style={{ top }}>
            {title}
          </div>
        ),
      )}
    </div>
  );
}
