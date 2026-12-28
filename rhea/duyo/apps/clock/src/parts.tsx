/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';
import { hour12, onShown, onTimeChange } from '#kit';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { countdownText, stopwatchText } from './model.js';

/**
 * The two parts of the Clock that no other app has: its face, and figures that run. Both move by themselves, many times
 * a second in one case, so they keep that to themselves and Duyo hears nothing of it.
 */

const turn = (degrees: number) => `rotate(${degrees} 135 135)`;

/** The time, each second, while it is shown. */
function useNow(running: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!running) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      clearTimeout(timer);
      setNow(new Date());
      // Behind a dark screen it would only keep the phone awake.
      if (document.visibilityState !== 'hidden') timer = setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    tick();
    const stops = [onShown(tick), onTimeChange(tick)];
    return () => {
      clearTimeout(timer);
      for (const stop of stops) stop();
    };
  }, [running]);
  return now;
}

function Face({ digital, running }: { digital: boolean; running: boolean }) {
  const now = useNow(running);
  const [h, m, s] = [now.getHours(), now.getMinutes(), now.getSeconds()];
  const words = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: hour12() });
  if (digital) {
    const [time, half] = words.split(/\s/);
    return (
      <div className="clock-digits">
        {time}
        {half && <small>{half}</small>}
      </div>
    );
  }
  return (
    <svg className="clock-face" viewBox="0 0 270 270" role="img" aria-label={words}>
      <circle cx="135" cy="135" r="133" fill="var(--rh-tint)" />
      {Array.from({ length: 60 }, (_, i) =>
        i % 5 ? (
          <path key={i} d="M135 17.600V13.600" stroke="var(--rh-off)" strokeWidth="1.6" transform={turn(i * 6)} />
        ) : (
          <path key={i} d="M135 23V13" stroke="var(--rh-text)" strokeWidth="3" transform={turn(i * 6)} />
        ),
      )}
      <path d="M135 135V76" stroke="#fff" strokeWidth="9" transform={turn((h % 12) * 30 + m / 2)} />
      <path d="M135 135V42" stroke="#fff" strokeWidth="6" transform={turn(m * 6 + s / 10)} />
      <g transform={turn(s * 6)}>
        <path d="M135 152V34" stroke="var(--rh-on)" strokeWidth="2.4" />
        <circle cx="135" cy="135" r="6.5" fill="var(--rh-on)" />
        <circle cx="135" cy="135" r="2.4" fill="var(--rh-bg)" />
      </g>
    </svg>
  );
}

/** Counts up from `since`, or down to `until`, or shows `text` when it has neither. Only the effect writes its text. */
function Figures({ since, until, text }: { since: number | null; until: number | null; text: string }) {
  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    let frame = 0;
    const write = () => {
      const now = until !== null ? countdownText(until - Date.now()) : since !== null ? stopwatchText(Date.now() - since) : text;
      if (element.current && element.current.textContent !== now) element.current.textContent = now;
      if (since !== null || until !== null) frame = requestAnimationFrame(write);
    };
    write();
    return () => cancelAnimationFrame(frame);
  }, [since, until, text]);
  return <div ref={element} className="clock-digits" role="timer" />;
}

export const clockPack = createPack('clock', [
  adapt({
    name: 'Clock.Face',
    component: Face,
    published: { digital: false, running: true },
    props: (node) => ({ digital: node.digital, running: node.running }),
  }),
  adapt({
    name: 'Clock.Figures',
    component: Figures,
    published: { since: null, until: null, text: '' },
    props: (node) => ({ since: node.since, until: node.until, text: node.text }),
  }),
]);
