/** @jsxRuntime automatic @jsxImportSource react */
import { fit, type Size } from '#kit/media/zoom.js';
import { adapt, createPack } from '@duyojs/duyo/react';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';

import { dragged, matrix, middle, PLAIN, type Look, type Part } from './edit.js';

/** What a canvas draws the picture with, once it is on the page. */
export const FILTER = 'url(#gallery-look)';

interface Props {
  src: Blob | null;
  look: Look;
  /** Whether the frame is there, and its width by its height; 0 is any. */
  cropping: boolean;
  aspect: number;
  /** Its size, and a few of its pixels; `null` if it is no picture. */
  onReady: (about: (Size & { pixels: Uint8ClampedArray }) | null) => void;
  onCrop: (part: Part) => void;
}

const CORNERS = ['nw', 'ne', 'sw', 'se'] as const;
const PAD = 24;

function few(image: HTMLImageElement): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 100;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, 100, 100);
  return context.getImageData(0, 0, 100, 100).data;
}

/** The colours of a picture, changed the same way on the screen and in the saved file. */
function Looks({ exposure, effect, enhance }: Look) {
  const values = matrix(effect);
  const gamma = 2 ** -exposure;
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <filter id="gallery-look" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
        {enhance && (
          <feComponentTransfer>
            <feFuncR type="linear" {...enhance[0]} />
            <feFuncG type="linear" {...enhance[1]} />
            <feFuncB type="linear" {...enhance[2]} />
          </feComponentTransfer>
        )}
        {values && <feColorMatrix type="matrix" values={values} />}
        <feComponentTransfer>
          <feFuncR type="gamma" exponent={gamma} />
          <feFuncG type="gamma" exponent={gamma} />
          <feFuncB type="gamma" exponent={gamma} />
        </feComponentTransfer>
      </filter>
    </svg>
  );
}

export const changed = ({ exposure, effect, enhance }: Look): boolean => exposure !== 0 || effect !== 'none' || !!enhance;

function Crop({ src, look, cropping, aspect, onReady, onCrop }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<Size>({ width: 360, height: 400 });
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [url, setUrl] = useState('');
  const [part, setPart] = useState<Part>(middle(0, size));
  const held = useRef<{ what: (typeof CORNERS)[number] | 'move'; x: number; y: number; part: Part } | null>(null);
  useLayoutEffect(() => {
    const own = element.current!;
    const measure = () => own.clientWidth && setRoom({ width: own.clientWidth, height: own.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watcher = new ResizeObserver(measure);
    watcher.observe(own);
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    if (!src) return;
    const made = URL.createObjectURL(src);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [src]);
  // Another shape begins as large as it can be.
  useEffect(() => {
    if (!size.width) return;
    const next = middle(aspect, size);
    setPart(next);
    onCrop(next);
  }, [aspect, size]);

  const at = fit(size, { width: room.width - 2 * PAD, height: room.height - 2 * PAD });
  const down = (what: NonNullable<typeof held.current>['what']) => (event: PointerEvent) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = { what, x: event.clientX, y: event.clientY, part };
  };
  const move = (event: PointerEvent) => {
    const from = held.current;
    if (!from) return;
    const by = { x: (event.clientX - from.x) / at.width, y: (event.clientY - from.y) / at.height };
    setPart(dragged(from.part, from.what, by, aspect && (aspect * at.height) / at.width, { width: Math.min(1, 56 / at.width), height: Math.min(1, 56 / at.height) }));
  };
  const up = () => {
    if (!held.current) return;
    held.current = null;
    onCrop(part);
  };
  const percent = (value: number) => `${value * 100}%`;
  return (
    <div ref={element} className="gallery-crop">
      <Looks {...look} />
      {url && (
        <div style={{ position: 'relative', width: at.width, height: at.height }}>
          <img
            src={url}
            alt=""
            draggable={false}
            style={{ width: '100%', height: '100%', filter: changed(look) ? FILTER : undefined }}
            onLoad={({ currentTarget: image }) => {
              const found = { width: image.naturalWidth, height: image.naturalHeight };
              setSize(found);
              onReady({ ...found, pixels: few(image) });
            }}
            onError={() => onReady(null)}
          />
          {cropping && at.width > 0 && (
            <div className="gallery-frame" style={{ left: percent(part.x), top: percent(part.y), width: percent(part.width), height: percent(part.height) }} onPointerDown={down('move')} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
              {CORNERS.map((corner) => (
                <span key={corner} data-corner={corner} onPointerDown={down(corner)} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const galleryPack = createPack('gallery', [
  adapt({
    name: 'Gallery.Crop',
    component: Crop,
    published: { src: null, look: PLAIN, cropping: false, aspect: 0 },
    events: { onReady: '', onCrop: '' },
    props: (node) => ({
      src: node.src,
      look: node.look,
      cropping: node.cropping,
      aspect: node.aspect,
      onReady: (value: unknown) => node.doReady({ value }),
      onCrop: (value: unknown) => node.doCrop({ value }),
    }),
  }),
]);
