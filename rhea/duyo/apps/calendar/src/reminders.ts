import { answer, phone, stayAwake, type Request } from '#kit';
import { notice, takeNotices } from '#kit/notes.js';

import { addDays, DAY, HOUR, sameDay, startText, timesOn, dayOf, type Occurrence } from './model.js';
import { accounts, between, wished } from './store.js';

/**
 * The phone is asked to wake the calendar for the next reminder only, and when that has come for the one after it. The
 * same for looking for news in the accounts.
 */

/** No reminder is longer before its event than this. One that is, from another program, comes late. */
const AHEAD = 35;
/** The phone wakes the calendar this often even with nothing to remind of, for what lies further ahead. */
const LOOK_AGAIN = 20 * DAY;

export type Wake = { type: 'reminder'; at: number } | { type: 'look' } | { type: 'sync' };

export interface Due {
  at: number;
  occurrence: Occurrence;
}
const dueOf = (occurrence: Occurrence): Due[] =>
  occurrence.reminders.map((seconds) => {
    // Nine in the morning is nine on the clock, also on the day it is changed.
    const day = new Date(occurrence.start);
    const at = occurrence.allDay ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, 0, seconds).getTime() : occurrence.start + seconds * 1000;
    return { at, occurrence };
  });

/** The reminders from one moment to another, both included. */
export const remindersBetween = (from: number, to: number): Due[] =>
  between(addDays(new Date(from), -2), addDays(new Date(to), AHEAD))
    .flatMap(dueOf)
    .filter(({ at }) => at >= from && at <= to)
    .sort((a, b) => a.at - b.at);

async function wakeAt(kinds: Array<Wake['type']>, date: Date | null, data: Wake, keep = false): Promise<void> {
  const { mozAlarms } = phone();
  const set = await answer(mozAlarms.getAll());
  if (keep && date && set.some(({ data: of }) => (of as Wake | null)?.type === data.type)) return;
  // Those of Gaia's Calendar, which had no such kinds, go with the first of ours.
  for (const { id, data: of } of set) {
    const kind = (of as Wake | null)?.type;
    if (!kind || !['reminder', 'look', 'sync'].includes(kind) || kinds.includes(kind)) mozAlarms.remove(id);
  }
  if (date) await answer(mozAlarms.add(date, 'ignoreTimezone', data));
}

let line: Promise<unknown> = Promise.resolve();
/** One after the other: two at once would each leave an alarm behind. */
const next = (what: () => Promise<void>): Promise<void> => {
  const run = line.then(what);
  line = run.catch((error: unknown) => console.warn(`The phone will not wake the calendar: ${String(error)}`));
  return run;
};

/** Has the phone wake the calendar for the next reminder. Called whenever events have changed. */
export const planReminders = (): Promise<void> =>
  next(async () => {
    const now = Date.now();
    const [first] = remindersBetween(now + 1, now + LOOK_AGAIN);
    await wakeAt(['reminder', 'look'], new Date(first ? first.at : now + LOOK_AGAIN), first ? { type: 'reminder', at: first.at } : { type: 'look' });
  });

/** The same for the accounts: when there are any, and as often as is wished. One that is set stays, unless that is `anew`. */
export const planSync = (anew = false): Promise<void> =>
  next(async () => {
    const { every } = wished();
    const some = accounts().some(({ kind }) => kind !== 'local');
    await wakeAt(['sync'], some && every ? new Date(Date.now() + every * 60_000) : null, { type: 'sync' }, !anew);
  });

export interface Noted {
  eventId: string;
  key: string;
}

/** Tells of all that was due since `from`. When the phone was off for long, only of what is not over yet. */
export async function remind(from: number, clicked: (what: Noted) => void): Promise<void> {
  const awake = stayAwake('cpu', 30_000);
  const now = Date.now();
  // Several reminders of one event at once are one notice.
  const due = new Map(remindersBetween(from, now).map(({ at, occurrence }) => [occurrence.key, { at, occurrence }]));
  for (const { at, occurrence } of due.values()) {
    if (Math.max(occurrence.end, at + HOUR) < now) continue;
    const { title, place, start, allDay, key, eventId } = occurrence;
    const name = title || 'Event';
    const days = Math.round((dayOf(start).getTime() - dayOf(now).getTime()) / DAY);
    const when = !allDay ? startText(start, now) : days === 0 ? 'is today' : days === 1 ? 'is tomorrow' : days > 1 ? `is in ${days} days` : 'has begun';
    const times = timesOn(dayOf(start), occurrence).filter((time) => time && time !== '…').join(' – ');
    const day = sameDay(start, now) ? '' : new Date(start).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    notice(`${name} ${when}`, { body: [day, times, place].filter(Boolean).join(', '), tag: key, data: { eventId, key } satisfies Noted, icon: '/rhea/skin/icons/calendar.svg' }, () => clicked({ eventId, key }));
  }
  awake();
}

/** An event was changed or removed: what was told of it is no longer true. */
export const takeBack = (eventId: string): void => takeNotices<Noted | undefined>((data) => data?.eventId === eventId);

/** Calendar in front. */
export const comeToFront = async (): Promise<void> => {
  const self = await answer(phone<{ mozApps: { getSelf(): Request<{ launch(): void } | null> } }>().mozApps.getSelf());
  self?.launch();
};
