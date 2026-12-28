import { answer, phone } from '#kit';

import type { Due } from './model.js';

/** The timer and the stopwatch, kept while the app is closed. The phone wakes up when the timer runs out. */

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}
const write = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));

export interface Countdown {
  /** When it ends; `null` while it stands. */
  until: number | null;
  /** What is left while it stands. */
  left: number;
  sound: string;
  vibrate: boolean;
  /** The number of the phone's alarm for it. */
  alarm?: number;
}

export const countdown = {
  get: (): Countdown | null => {
    const kept = read<Countdown | null>('clock.countdown', null);
    // Its message comes at once if it ran out just now; one that is long over was lost with the phone switched off.
    return kept?.until != null && kept.until < Date.now() - 60_000 ? null : kept;
  },
  /** Keeps the timer as it is now and asks the phone to wake up for its end. */
  async set(state: Countdown | null): Promise<void> {
    const before = read<Countdown | null>('clock.countdown', null);
    if (before?.alarm !== undefined) phone().mozAlarms.remove(before.alarm);
    write('clock.countdown', state && { ...state, alarm: undefined });
    if (state?.until == null) return;
    const due: Due = { type: 'timer', label: '', sound: state.sound, vibrate: state.vibrate };
    const alarm = await answer(phone().mozAlarms.add(new Date(state.until), 'ignoreTimezone', due));
    // The user may have been faster than the phone.
    if (read<Countdown | null>('clock.countdown', null)?.until === state.until) write('clock.countdown', { ...state, alarm });
    else phone().mozAlarms.remove(alarm);
  },
};

export interface Stopwatch {
  /** When it was started, less what it had already run; `null` while it stands. */
  since: number | null;
  /** What it shows while it stands. */
  held: number;
  laps: number[];
}

export const stopwatch = {
  get: (): Stopwatch => read('clock.stopwatch', { since: null, held: 0, laps: [] }),
  set: (state: Stopwatch) => write('clock.stopwatch', state),
};
