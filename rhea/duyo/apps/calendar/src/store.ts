import { settings } from '#kit';
import { kept, openDb, wait } from '#kit/db.js';

import { addDays, dayOf, localAccount, localCalendar, MORNING, type Account, type Calendar, type Event, type Occurrence } from './model.js';
import { oldCalendar } from './old.js';
import { occurrences } from './series.js';

/**
 * The accounts, their calendars and the events. All of them are held in memory: a phone's calendar is a few thousand
 * lines, and every page asks for some of them.
 */

interface Stores {
  accounts: Account;
  calendars: Calendar;
  events: Event;
}
type Name = keyof Stores;

export interface Wishes {
  /** Reminders a new event begins with, in seconds from its start. */
  timed: number | null;
  wholeDay: number | null;
  /** How often accounts are asked for news, in minutes. */
  every: number | null;
  /** Where the last new event went. */
  calendar: string | null;
}

let opening: Promise<IDBDatabase> | undefined;
const db = () =>
  (opening ??= openDb('calendar', 1, (made) => {
    for (const name of ['accounts', 'calendars', 'events']) made.createObjectStore(name, { keyPath: 'id' });
  }));

const all: { [K in Name]: Map<string, Stores[K]> } = { accounts: new Map(), calendars: new Map(), events: new Map() };
const USUAL: Wishes = { timed: -300, wholeDay: MORNING, every: 15, calendar: null };
let wishes = USUAL;

const listeners = new Set<() => void>();
/** Tells when anything of it changed. Returns how to stop. */
export function onChange(changed: () => void): () => void {
  listeners.add(changed);
  return () => listeners.delete(changed);
}
let told = false;
/** Many changes at once are told once. */
function tell(): void {
  if (told) return;
  told = true;
  queueMicrotask(() => {
    told = false;
    for (const listener of [...listeners]) listener();
  });
}

const done = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('The calendar was not saved'));
  });

/** Saves and removes at once, all of it or nothing. */
export async function change(what: { [K in Name]?: { save?: Array<Stores[K]>; remove?: string[] } }): Promise<void> {
  const names = Object.keys(what) as Name[];
  const transaction = (await db()).transaction(names, 'readwrite');
  for (const name of names) {
    const store = transaction.objectStore(name);
    for (const one of what[name]!.save ?? []) store.put(one);
    for (const id of what[name]!.remove ?? []) store.delete(id);
  }
  await done(transaction);
  for (const name of names) {
    const map = all[name] as Map<string, unknown>;
    for (const one of what[name]!.save ?? []) map.set(one.id, one);
    for (const id of what[name]!.remove ?? []) map.delete(id);
  }
  tell();
}

let loading: Promise<void> | undefined;
async function read(): Promise<void> {
  const transaction = (await db()).transaction(['accounts', 'calendars', 'events'], 'readonly');
  const lists = await Promise.all((['accounts', 'calendars', 'events'] as const).map((name) => wait(transaction.objectStore(name).getAll() as IDBRequest<Array<Stores[Name]>>)));
  (['accounts', 'calendars', 'events'] as const).forEach((name, at) => (all[name] = new Map(lists[at]!.map((one) => [one.id, one])) as never));
  wishes = { ...wishes, ...(await kept.get<Partial<Wishes>>('calendar.wishes', {})) };
  // The very first time: what Gaia's Calendar had comes along.
  if (!all.accounts.size) {
    const old = await oldCalendar().catch((error: unknown) => (console.warn(`The old calendar cannot be read: ${String(error)}`), null));
    if (old?.wishes) await wish(old.wishes);
    await change({
      accounts: { save: [localAccount, ...(old?.accounts ?? [])] },
      calendars: { save: [{ ...localCalendar, shown: old?.localShown ?? true }, ...(old?.calendars ?? [])] },
      events: { save: old?.events ?? [] },
    });
  }
}
/** Has to be over before anything else is asked. */
export const load = (): Promise<void> => (loading ??= read());
/** For the tests: as if the app had been started anew. */
export const forget = (): void => {
  loading = undefined;
  wishes = USUAL;
};

export const accounts = (): Account[] => [...all.accounts.values()];
export const account = (id: string): Account | undefined => all.accounts.get(id);
export const calendars = (): Calendar[] => {
  const order = accounts().map(({ id }) => id);
  return [...all.calendars.values()].sort((a, b) => order.indexOf(a.accountId) - order.indexOf(b.accountId) || a.name.localeCompare(b.name));
};
export const calendar = (id: string): Calendar | undefined => all.calendars.get(id);
export const event = (id: string): Event | undefined => all.events.get(id);
export const eventsOf = (calendarId: string): Event[] => [...all.events.values()].filter((one) => one.calendarId === calendarId);

export const wished = (): Wishes => wishes;
export async function wish(changed: Partial<Wishes>): Promise<void> {
  wishes = { ...wishes, ...changed };
  await kept.set('calendar.wishes', wishes);
}

/** What there is from one moment to another in the calendars that are shown: whole days first, then as they begin. */
export function between(from: Date, to: Date): Occurrence[] {
  const found: Occurrence[] = [];
  for (const one of all.events.values()) if (all.calendars.get(one.calendarId)?.shown) found.push(...occurrences(one, from.getTime(), to.getTime()));
  return found.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start || b.end - a.end || a.title.localeCompare(b.title));
}

/** Takes away an account with all that came from it. */
export async function removeAccount(id: string): Promise<void> {
  const own = calendars().filter(({ accountId }) => accountId === id);
  await change({
    accounts: { remove: [id] },
    calendars: { remove: own.map((one) => one.id) },
    events: { remove: own.flatMap((one) => eventsOf(one.id).map((event) => event.id)) },
  });
}

/** Home shows the next event while the calendar is closed: what comes, its title and when, and nothing else. */
const UPCOMING = 'rhea.calendar.upcoming';
let published = '';
export async function publish(now = new Date()): Promise<void> {
  const today = dayOf(now);
  const coming = between(today, addDays(today, 60))
    .sort((a, b) => a.start - b.start)
    .slice(0, 100)
    .map(({ title, start, end, allDay }) => ({ title, start, end, allDay }));
  const text = JSON.stringify(coming);
  if (text === published) return;
  published = text;
  await settings.set({ [UPCOMING]: coming });
}
