import { timeText } from '#kit';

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

export const dayOf = (date: Date | number): Date => {
  const at = new Date(date);
  return new Date(at.getFullYear(), at.getMonth(), at.getDate());
};
export const addDays = (day: Date, days: number): Date => new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
export const addMonths = (day: Date, months: number): Date => {
  const last = new Date(day.getFullYear(), day.getMonth() + months + 1, 0);
  return new Date(last.getFullYear(), last.getMonth(), Math.min(day.getDate(), last.getDate()));
};
export const sameDay = (a: Date | number, b: Date | number): boolean => dayOf(a).getTime() === dayOf(b).getTime();
/** Whole days between two days, whatever the clocks did in between. */
export const daysBetween = (from: Date, to: Date): number => Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / DAY);

/** A whole day as it is kept, and back. */
export const keptDay = (day: Date): number => Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
export const shownDay = (kept: number): Date => {
  const day = new Date(kept);
  return new Date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
};

/** The day a week begins on here: 0 is Sunday. */
export function weekStart(language = navigator.language): number {
  try {
    const locale = new Intl.Locale(language) as Intl.Locale & { getWeekInfo?(): { firstDay: number }; weekInfo?: { firstDay: number } };
    const info = locale.getWeekInfo?.() ?? locale.weekInfo;
    if (info) return info.firstDay % 7;
    // An older engine: Sunday in America and a few more, Monday elsewhere.
    return ['US', 'CA', 'MX', 'BR', 'JP', 'KR', 'TW', 'IL', 'IN', 'ZA', 'AU'].includes(locale.maximize().region ?? '') ? 0 : 1;
  } catch {
    return 1;
  }
}
export const weekOf = (day: Date, first = weekStart()): Date => addDays(day, -((day.getDay() - first + 7) % 7));

/** The weeks that show a month, each as its first day. */
export function weeksOf(month: Date, first = weekStart()): Date[] {
  const begin = weekOf(new Date(month.getFullYear(), month.getMonth(), 1), first);
  const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const weeks: Date[] = [];
  for (let week = begin; week < next; week = addDays(week, 7)) weeks.push(week);
  return weeks;
}

/** Where the days on the week page begin: five are shown, Monday to Friday, or five from Saturday or Sunday on. */
export function fiveDaysOf(day: Date): Date {
  const weekday = (day.getDay() + 6) % 7;
  return weekday < 5 ? addDays(day, -weekday) : day;
}

// ---- Words -----------------------------------------------------------------------------------------------------------

export const monthText = (day: Date): string => day.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
export const longDay = (day: Date | number): string => new Date(day).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

/** When something is, in a sentence. */
export function whenText({ allDay, start, end }: Pick<Occurrence, 'allDay' | 'start' | 'end'>): string {
  if (allDay) {
    const last = addDays(dayOf(end), -1);
    return last > dayOf(start) ? `All day from ${longDay(start)} to ${longDay(last)}` : `All day ${longDay(start)}`;
  }
  const [from, to] = [timeText(new Date(start)), timeText(new Date(end))];
  return sameDay(start, end) || end - start < 1 ? `${longDay(start)} from ${from} to ${to}` : `From ${from} ${longDay(start)} to ${to} ${longDay(end)}`;
}

/** The time on one day, for a line in a list: an event of several days begins or ends on others. */
export function timesOn(day: Date, { allDay, start, end }: Occurrence): [string, string] {
  const next = addDays(day, 1).getTime();
  if (allDay || (start <= day.getTime() && end >= next)) return ['All day', ''];
  return [start < day.getTime() ? '…' : timeText(new Date(start)), end > next ? '…' : timeText(new Date(end))];
}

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

// ---- Side by side ----------------------------------------------------------------------------------------------------

export interface Placed<T> {
  item: T;
  /** Which column of how many. */
  column: number;
  columns: number;
}

/** Puts what is at the same time next to each other. */
export function sideBySide<T extends { start: number; end: number }>(items: T[], least = 0): Array<Placed<T>> {
  const placed: Array<Placed<T>> = [];
  let group: Array<Placed<T>> = [];
  let ends: number[] = [];
  const close = () => {
    for (const one of group) one.columns = ends.length;
    group = [];
    ends = [];
  };
  for (const item of [...items].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (ends.every((end) => end <= item.start)) close();
    let column = ends.findIndex((end) => end <= item.start);
    if (column < 0) column = ends.length;
    ends[column] = Math.max(item.end, item.start + least);
    const one = { item, column, columns: 1 };
    group.push(one);
    placed.push(one);
  }
  close();
  return placed;
}
