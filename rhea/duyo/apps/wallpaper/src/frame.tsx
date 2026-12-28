/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';

/** A picture as big as the screen at least, in pixels of the page, and how far it is moved. */
export interface Place {
  width: number;
  height: number;
  x: number;
  y: number;
}

/** In the middle, and just big enough to leave nothing of the screen free. */
export function cover(picture: { width: number; height: number }, screen: { width: number; height: number }): Place {
  const scale = Math.max(screen.width / picture.width, screen.height / picture.height);
  const width = picture.width * scale;
  const height = picture.height * scale;
  return { width, height, x: (screen.width - width) / 2, y: (screen.height - height) / 2 };
}

/** Moved, but never so far that an edge comes into view. */
export const moved = (place: Place, by: { x: number; y: number }, screen: { width: number; height: number }): Place => ({
  ...place,
  x: Math.min(0, Math.max(screen.width - place.width, place.x + by.x)),
  y: Math.min(0, Math.max(screen.height - place.height, place.y + by.y)),
});

const screenNow = () => ({ width: window.innerWidth, height: window.innerHeight });

/** The part of the picture that shows, in the pixels of the phone's screen. */
export function cut(image: HTMLImageElement, place: Place): Promise<Blob> {
  const { width, height } = screenNow();
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * devicePixelRatio);
  canvas.height = Math.ceil(height * devicePixelRatio);
  const scale = image.naturalWidth / place.width;
  canvas.getContext('2d')!.drawImage(image, -place.x * scale, -place.y * scale, width * scale, height * scale, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture cannot be cut'))), 'image/jpeg', 0.92));
}

interface Props {
  src: Blob | null;
  /** Hands over how to cut it, as soon as the picture is there; `null` if it is none. */
  onReady: (cut: (() => Promise<Blob>) | null) => void;
}

/** The picture over the whole screen, which is moved with a finger. */
function Frame({ src, onReady }: Props) {
  const image = useRef<HTMLImageElement>(null);
  const [url, setUrl] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const now = useRef(place);
  now.current = place;
  const finger = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!src) return;
    const made = URL.createObjectURL(src);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [src]);

  const move = (event: PointerEvent) => {
    const from = finger.current;
    if (!from || !place) return;
    finger.current = { x: event.clientX, y: event.clientY };
    setPlace(moved(place, { x: event.clientX - from.x, y: event.clientY - from.y }, screenNow()));
  };
  return (
    <div
      className="wallpaper-frame"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        finger.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerMove={move}
      onPointerUp={() => (finger.current = null)}
      onPointerCancel={() => (finger.current = null)}
    >
      {url && (
        <img
          ref={image}
          src={url}
          alt=""
          draggable={false}
          style={place ? { width: place.width, height: place.height, transform: `translate(${place.x}px, ${place.y}px)` } : { visibility: 'hidden' }}
          onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) => {
            setPlace(cover({ width, height }, screenNow()));
            onReady(() => cut(image.current!, now.current!));
          }}
          onError={() => onReady(null)}
        />
      )}
    </div>
  );
}

export const wallpaperPack = createPack('wallpaper', [
  adapt({
    name: 'Wallpaper.Frame',
    component: Frame,
    published: { src: null },
    events: { onReady: '' },
    props: (node) => ({ src: node.src, onReady: (value: unknown) => node.doReady({ value }) }),
  }),
]);
