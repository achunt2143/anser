import { hour12 } from '#kit';
import {
  addDays,
  addMonths,
  dayOf,
  daysBetween,
  longDay,
  sameDay,
  sideBySide,
  timesOn as packTimesOn,
  weekOf,
  weeksOf,
  weekStart,
  whenText as packWhenText,
  type Placed,
} from '@duyojs/rhea/calendar';

export { addDays, addMonths, dayOf, daysBetween, longDay, sameDay, sideBySide, weekOf, weeksOf, weekStart, type Placed };

/** What the calendar keeps, and how days, times and reminders are said. */

export interface Account {
  id: string;
  /** `local` is the phone itself; the others are CalDAV, with an address that is known or typed. */
  kind: 'local' | 'yahoo' | 'caldav';
  url: string;
  user: string;
  password: string;
  /** Where the server says its calendars are. */
  home: string;
  /** Why it could not be reached last time. */
  error: Trouble | null;
}
export type Trouble = 'login' | 'server' | 'offline' | 'other';

export interface Calendar {
  id: string;
  accountId: string;
  name: string;
  colour: string;
  shown: boolean;
  writable: boolean;
  /** Only of an account: where it is, and what changes on the server with each change in it. */
  url: string;
  tag: string;
}

/** What an event is, as the form changes it. */
export interface Details {
  title: string;
  place: string;
  notes: string;
  allDay: boolean;
  /** A moment; of a whole day its midnight in UTC, as a day is the same one everywhere. The end is not part of it. */
  start: number;
  end: number;
  /** Seconds from the start: -300 is five minutes before. */
  reminders: number[];
}

export interface Event extends Details {
  id: string;
  calendarId: string;
  /** From an account: its text there, which has more than we show, its address and its version. */
  ics: string;
  url: string;
  etag: string;
  /** It repeats, which only its text can say. Such ones can be looked at, not changed, as in Gaia. */
  repeats: boolean;
}

/** An event at one of its times. `start` and `end` are moments here for whole days, too: midnights of this phone. */
export interface Occurrence extends Details {
  key: string;
  eventId: string;
  calendarId: string;
}

export const LOCAL = 'local';
/** The phone's own calendar, in the colour of the app. */
export const localAccount: Account = { id: LOCAL, kind: 'local', url: '', user: '', password: '', home: '', error: null };
export const localCalendar: Calendar = { id: LOCAL, accountId: LOCAL, name: 'Offline calendar', colour: '#ff9500', shown: true, writable: true, url: '', tag: '' };

/** For the calendars of accounts, one after the other: to tell them apart matters more than the colours the server has. */
export const COLOURS = ['#00aacc', '#8fb900', '#df4784', '#e0a800', '#2f7fd0', '#5f9a08', '#33a185'];
export function nextColour(used: string[]): string {
  const counts = COLOURS.map((colour) => used.filter((one) => one === colour).length);
  return COLOURS[counts.indexOf(Math.min(...counts))]!;
}

// ---- Days ------------------------------------------------------------------------------------------------------------

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** A whole day as it is kept, and back. */
export const keptDay = (day: Date): number => Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
export const shownDay = (kept: number): Date => {
  const day = new Date(kept);
  return new Date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
};

/** Where the days on the week page begin: five are shown, Monday to Friday, or five from Saturday or Sunday on. */
export function fiveDaysOf(day: Date): Date {
  const weekday = (day.getDay() + 6) % 7;
  return weekday < 5 ? addDays(day, -weekday) : day;
}

// ---- Words -----------------------------------------------------------------------------------------------------------

export const monthText = (day: Date): string => day.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

/** When something is, in a sentence. */
export const whenText = (event: Pick<Occurrence, 'allDay' | 'start' | 'end'>, half = hour12()): string => packWhenText(event, half);

/** The time on one day, for a line in a list: an event of several days begins or ends on others. */
export const timesOn = (day: Date, event: Pick<Occurrence, 'allDay' | 'start' | 'end'>, half = hour12()): [string, string] => packTimesOn(day, event, half);

const UNITS: Array<[string, number]> = [
  ['week', 604800],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
];
/** `5 minutes`, in the largest unit that fits without a rest. */
export function lengthWords(seconds: number): string {
  const all = Math.abs(seconds);
  const [unit, size] = UNITS.find(([, size]) => all >= size && all % size === 0) ?? ['minute', 60];
  const number = Math.round(all / size);
  return `${number} ${unit}${number === 1 ? '' : 's'}`;
}

/** Reminders of whole days are at nine in the morning. */
export const MORNING = 9 * 3600;
export const TIMED_REMINDERS = [0, -300, -900, -1800, -3600, -7200, -86400];
export const DAY_REMINDERS = [MORNING, MORNING - 86400, MORNING - 2 * 86400, MORNING - 7 * 86400, MORNING - 14 * 86400];
export const MOST_REMINDERS = 5;

export function reminderText(seconds: number, allDay: boolean): string {
  const from = allDay && DAY_REMINDERS.includes(seconds) ? seconds - MORNING : seconds;
  if (from === 0) return allDay ? 'On day of event' : 'At time of event';
  return `${lengthWords(from)} ${from < 0 ? 'before' : 'after'}`;
}

export const NONE = 'none';
/** To choose from, with the one that is set even if it is none of ours. */
export function reminderChoices(allDay: boolean, set?: number | null): Array<{ value: number | string; label: string }> {
  const usual = allDay ? DAY_REMINDERS : TIMED_REMINDERS;
  const all = typeof set === 'number' && !usual.includes(set) ? [...usual, set] : usual;
  return [{ value: NONE, label: 'None' }, ...all.map((value) => ({ value, label: reminderText(value, allDay) }))];
}

/** `starting in 5 minutes`, `started 2 hours ago`. */
export function startText(start: number, now: number): string {
  const minutes = Math.round((start - now) / MINUTE);
  if (minutes === 0) return 'starting now';
  const all = Math.abs(minutes);
  const words = all < 90 ? lengthWords(all * 60).replace(/^1 hour$/, '1 hour') : all < 36 * 60 ? lengthWords(Math.round(all / 60) * 3600) : lengthWords(Math.round(all / 1440) * 86400);
  return minutes > 0 ? `starting in ${words}` : `started ${words} ago`;
}

export const TROUBLES: Record<Trouble, string> = {
  login: 'Wrong login and/or password',
  server: 'Server error. Check your login and try again.',
  offline: 'No connection. Check your network configuration and try again.',
  other: 'Something is wrong. Try again later.',
};
