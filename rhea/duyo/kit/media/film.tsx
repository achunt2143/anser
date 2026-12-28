/** @jsxRuntime automatic @jsxImportSource react */
import { Glyph } from '@duyojs/rhea';
import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { onShown, stayAwake } from '../phone.js';
import { lengthText } from './library.js';

export interface FilmProps {
  /** A file, or an address. */
  src: Blob | string | null;
  label: string;
  /** Where to begin, in seconds. */
  from: number;
  /** Text for those who cannot hear it, as WebVTT. */
  captions: Blob | null;
  autoplay: boolean;
  /** The controls are shown or hidden: what is around the video may follow. */
  onChrome: (shown: boolean) => void;
  /** Where it is now: told when it pauses, ends or goes away. */
  onLeft: (at: number) => void;
  onEnded: () => void;
  onFailed: (reason: 'network' | 'type' | 'other') => void;
}

/** How long the controls stay when nobody touches them, and how far a tap on the arrows goes. */
const HIDE_MS = 3000;
const JUMP = 10;

/** The bar under a video or a song, with the time before and behind it. */
export function Seek({ at, length, onSeek }: { at: number; length: number; onSeek: (at: number) => void }) {
  const share = length ? Math.min(100, (at / length) * 100) : 0;
  return (
    <div className="kit-seek">
      <span>{lengthText(at)}</span>
      <div className="rhea-slider">
        <input type="range" aria-label="Position" aria-valuetext={`${lengthText(at)} of ${lengthText(length)}`} min={0} max={length || 1} step="any" value={Math.min(at, length || 1)} style={{ '--at': `${share}%` } as CSSProperties} onChange={(event) => onSeek(Number(event.target.value))} />
      </div>
      <span>{lengthText(length)}</span>
    </div>
  );
}

/** A tap jumps, holding it down goes on until it is let go. */
export function Arrow({ icon, label, tone, onJump, onHold }: { icon: string; label: string; tone?: string; onJump: () => void; onHold: () => () => void }) {
  const held = useRef<{ timer?: ReturnType<typeof setTimeout>; stop?: () => void }>({});
  const let_ = (jump: boolean) => {
    const { timer, stop } = held.current;
    held.current = {};
    clearTimeout(timer);
    stop?.();
    if (jump && timer && !stop) onJump();
  };
  useEffect(() => () => let_(false), []);
  return (
    <button
      type="button"
      className="rhea-round-button"
      data-tone={tone || undefined}
      aria-label={label}
      onPointerDown={() => (held.current = { timer: setTimeout(() => (held.current.stop = onHold()), 500) })}
      onPointerUp={() => let_(true)}
      onPointerLeave={() => let_(false)}
      onPointerCancel={() => let_(false)}
      onContextMenu={(event) => event.preventDefault()}
      onClick={(event) => event.detail === 0 && onJump() /* from a keyboard */}
    >
      <Glyph name={icon} size={28} />
    </button>
  );
}

/** A video with its controls, which go away while it plays. */
export function Film(props: FilmProps) {
  const { src, label, captions, autoplay } = props;
  const video = useRef<HTMLVideoElement>(null);
  const said = useRef(props);
  said.current = props;
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [time, setTime] = useState({ at: 0, length: 0 });
  const [chrome, setChrome] = useState(true);
  const touched = useRef(0);

  useEffect(() => {
    if (!(src instanceof Blob)) return setUrl(src ?? '');
    const made = URL.createObjectURL(src);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [src]);
  useEffect(() => {
    if (!captions) return setText('');
    const made = URL.createObjectURL(captions);
    setText(made);
    return () => URL.revokeObjectURL(made);
  }, [captions]);

  const play = () => {
    const own = video.current;
    // Refused because another one was opened, or it was closed: nothing to tell.
    own?.play().catch((error: DOMException) => error.name !== 'AbortError' && console.warn(`It does not play: ${error.message}`));
  };
  // Out of sight a video stops. When it goes away, where it was is told once more.
  useEffect(() => {
    const stop = onShown((shown) => !shown && video.current?.pause());
    const own = video.current!;
    (own as unknown as { mozAudioChannelType: string }).mozAudioChannelType = 'content';
    return () => {
      stop();
      if (own.currentTime > 0) said.current.onLeft(own.currentTime);
      own.pause();
      own.removeAttribute('src');
      own.load();
    };
  }, []);
  useEffect(() => (playing ? stayAwake('screen') : undefined), [playing]);

  const show = (shown: boolean) => {
    setChrome(shown);
    said.current.onChrome(shown);
  };
  useEffect(() => {
    if (!playing || !chrome) return;
    const timer = setInterval(() => Date.now() - touched.current > HIDE_MS && show(false), 500);
    return () => clearInterval(timer);
  }, [playing, chrome]);

  const seek = (at: number) => {
    const own = video.current!;
    touched.current = Date.now();
    own.currentTime = Math.max(0, Math.min(at, own.duration || at));
    setTime((old) => ({ ...old, at: own.currentTime }));
  };
  const run = (way: number) => () => {
    const timer = setInterval(() => seek(video.current!.currentTime + way * JUMP), 250);
    return () => clearInterval(timer);
  };
  const length = (own: HTMLVideoElement) => (Number.isFinite(own.duration) ? own.duration : own.currentTime);

  return (
    <div className="kit-film" data-chrome={chrome ? '' : undefined} onPointerDown={() => (touched.current = Date.now())}>
      <video
        ref={video}
        src={url || undefined}
        aria-label={label}
        preload="auto"
        onClick={() => show(!chrome)}
        onLoadedMetadata={({ currentTarget: own }) => {
          // Almost at the end is the end: then it begins again.
          const from = said.current.from;
          if (from > 0 && from < length(own) - 2) own.currentTime = from;
          setTime({ at: own.currentTime, length: length(own) });
          touched.current = Date.now();
          if (autoplay) play();
        }}
        onCanPlay={() => setWaiting(false)}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onTimeUpdate={({ currentTarget: own }) => setTime({ at: own.currentTime, length: length(own) })}
        onDurationChange={({ currentTarget: own }) => setTime({ at: own.currentTime, length: length(own) })}
        onPlay={() => setPlaying(true)}
        onPause={({ currentTarget: own }) => {
          setPlaying(false);
          if (!own.ended) props.onLeft(own.currentTime);
          show(true);
        }}
        onEnded={() => {
          setPlaying(false);
          show(true);
          props.onLeft(0);
          props.onEnded();
        }}
        onError={({ currentTarget: { error } }) => {
          // Without a source it is only being put away.
          if (!url || !error || error.code === 1) return;
          setWaiting(false);
          props.onFailed(error.code === 2 ? 'network' : error.code === 4 ? 'type' : 'other');
        }}
      >
        {text && <track kind="captions" src={text} label="Captions" default />}
      </video>
      {waiting && url && <span className="kit-waiting" role="progressbar" aria-label="Loading" />}
      <div className="kit-film-bar" {...(chrome ? {} : { inert: '' })}>
        <Seek {...time} onSeek={seek} />
        <div className="kit-film-buttons">
          <Arrow icon="rewind" label="Back 10 seconds" onJump={() => seek(video.current!.currentTime - JUMP)} onHold={run(-1)} />
          <button type="button" className="kit-play" aria-label={playing ? 'Pause' : 'Play'} onClick={() => (playing ? video.current!.pause() : play())}>
            <Glyph name={playing ? 'pause' : 'play'} size={34} />
          </button>
          <Arrow icon="forward" label="Forward 10 seconds" onJump={() => seek(video.current!.currentTime + JUMP)} onHold={run(1)} />
        </div>
      </div>
    </div>
  );
}
