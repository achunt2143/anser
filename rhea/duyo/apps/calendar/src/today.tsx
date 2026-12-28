/** @jsxRuntime automatic @jsxImportSource react */
import { adapt, createPack } from '@duyojs/duyo/react';
import { onShown, onTimeChange } from '#kit';
import { useEffect, useState } from 'react';

/** Today, which becomes another day at midnight. */
function useToday(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      clearTimeout(timer);
      setNow(new Date());
      if (document.visibilityState !== 'hidden') timer = setTimeout(tick, 60_000 - (Date.now() % 60_000));
    };
    tick();
    const stops = [onShown(tick), onTimeChange(tick)];
    return () => {
      clearTimeout(timer);
      for (const stop of stops) stop();
    };
  }, []);
  return now;
}

/** The way back to today, with today's date in it. */
function Today({ onTap }: { onTap: () => void }) {
  return (
    <button type="button" className="calendar-today" aria-label="Today" onClick={onTap}>
      <svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M3 5.500h24v22H3zM3 10.500h24M9 2.500v5M21 2.500v5" />
      </svg>
      <span>{useToday().getDate()}</span>
    </button>
  );
}

export const todayPack = createPack('calendar', [
  adapt({ name: 'Calendar.Today', component: Today, published: {}, events: { onPick: '' }, props: (node) => ({ onTap: () => node.doPick({}) }) }),
]);
