/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';
import { Glyph } from '@duyojs/duyo/rhea';
import { useEffect, useRef, useState, type PointerEvent } from 'react';

import type { Control } from './lens.js';

export interface Spot {
  x: number;
  y: number;
  state: 'looking' | 'sharp' | 'blurred';
}

interface FinderProps {
  control: Control | null;
  /** As a mirror shows it: the camera that looks at the user. */
  mirrored: boolean;
  grid: boolean;
  spot: Spot | null;
  /** Goes up with every photo: a blink says that it is taken. */
  taken: number;
  zoom: number;
  onFocus: (at: { x: number; y: number }) => void;
  onZoom: (zoom: number) => void;
}

/** What the camera sees. A tap makes that place sharp, two fingers bring it nearer. */
function Finder({ control, mirrored, grid, spot, taken, zoom, onFocus, onZoom }: FinderProps) {
  const video = useRef<HTMLVideoElement>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef({ far: 0, zoom: 1, pinched: false });
  useEffect(() => {
    const own = video.current! as HTMLVideoElement & { mozSrcObject: Control | null };
    own.mozSrcObject = control;
    if (control) own.play().catch(() => {}); // a new one came before it began
    return () => void (own.mozSrcObject = null);
  }, [control]);
  const far = () => {
    const [a, b] = [...fingers.current.values()];
    return Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1;
  };
  const down = (event: PointerEvent) => {
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.current.size === 1) pinch.current.pinched = false;
    if (fingers.current.size === 2) pinch.current = { far: far(), zoom, pinched: true };
  };
  const move = (event: PointerEvent) => {
    if (!fingers.current.has(event.pointerId)) return;
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.current.size === 2) onZoom(pinch.current.zoom * (far() / pinch.current.far));
  };
  const up = (event: PointerEvent) => {
    if (!fingers.current.delete(event.pointerId) || event.type === 'pointercancel' || fingers.current.size || pinch.current.pinched) return;
    const box = event.currentTarget.getBoundingClientRect();
    onFocus({ x: (event.clientX - box.left) / (box.width || 1), y: (event.clientY - box.top) / (box.height || 1) });
  };
  return (
    <div className="camera-finder" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <video ref={video} muted playsInline aria-label="What the camera sees" data-mirrored={mirrored || undefined} />
      {grid && <div className="camera-grid" />}
      {spot && <div className="camera-spot" data-state={spot.state} style={{ left: `${spot.x * 100}%`, top: `${spot.y * 100}%` }} />}
      {taken > 0 && <div key={taken} className="camera-blink" />}
    </div>
  );
}

interface ShutterProps {
  mode: 'picture' | 'video';
  active: boolean;
  disabled: boolean;
  onPress: () => void;
}
/** White for photos, in the colour of the app for videos. */
function Shutter({ mode, active, disabled, onPress }: ShutterProps) {
  const label = mode === 'picture' ? (active ? 'Cancel' : 'Take photo') : active ? 'Stop' : 'Record video';
  return (
    <button type="button" className="camera-shutter" aria-label={label} data-mode={mode} data-active={active || undefined} disabled={disabled} onClick={onPress}>
      <span />
    </button>
  );
}

/** What was taken last, round. A video may have no picture of itself. */
function Last({ kind, picture, onPress }: { kind: '' | 'pictures' | 'videos'; picture: Blob | null; onPress: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const made = picture ? URL.createObjectURL(picture) : '';
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [picture]);
  if (!kind) return <span className="camera-last" />;
  return (
    <button type="button" className="camera-last" aria-label={kind === 'videos' ? 'Last video' : 'Last photo'} onClick={onPress}>
      {url && <img key={url} src={url} alt="" draggable={false} />}
      {(kind === 'videos' || !url) && <Glyph name={kind === 'videos' ? 'play' : 'image'} size={20} />}
    </button>
  );
}

export const cameraPack = createPack('camera', [
  adapt({
    name: 'Camera.Finder',
    component: Finder,
    published: { control: null, mirrored: false, grid: false, spot: null, taken: 0, zoom: 1 },
    events: { onFocus: '', onZoom: '' },
    props: (node) => ({
      control: node.control,
      mirrored: node.mirrored,
      grid: node.grid,
      spot: node.spot,
      taken: node.taken,
      zoom: node.zoom,
      onFocus: (value: { x: number; y: number }) => node.doFocus({ value }),
      onZoom: (value: number) => node.doZoom({ value }),
    }),
  }),
  adapt({
    name: 'Camera.Shutter',
    component: Shutter,
    published: { mode: { default: 'picture', allowed: ['picture', 'video'] }, active: false, disabled: false },
    events: { onPress: '' },
    props: (node) => ({ mode: node.mode, active: node.active, disabled: node.disabled, onPress: () => node.doPress({}) }),
  }),
  adapt({
    name: 'Camera.Last',
    component: Last,
    published: { what: { default: '', allowed: ['', 'pictures', 'videos'] }, picture: null },
    events: { onPress: '' },
    props: (node) => ({ kind: node.what, picture: node.picture, onPress: () => node.doPress({}) }),
  }),
]);
