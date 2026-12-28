import { stayAwake } from '#kit';

import { calendarsIn, deleteEvent, fetchEvents, findHome, putEvent, versions, Wrong, type Login, type RemoteEvent } from './caldav.js';
import { DAY, nextColour, TROUBLES, type Account, type Calendar, type Details, type Event, type Trouble } from './model.js';
import { occurrences, readEvent, writeEvent } from './series.js';
import * as store from './store.js';

/** Between the calendars here and those of the accounts. */

/** So far back events are fetched, in days, as Gaia does. What was fetched once stays. */
const BACK = 30;
/** To see whether something that repeats still does. */
const FAR = 5 * 366 * DAY;

export const reasonOf = (error: unknown): Trouble | 'changed' => (error instanceof Wrong ? error.reason : 'other');
export const wordsFor = (error: unknown): string => {
  const reason = reasonOf(error);
  if (reason === 'other') console.warn(`The calendar cannot be synchronized: ${String(error)}`);
  return reason === 'changed' ? 'This event was changed elsewhere in the meantime. Please look at it again.' : TROUBLES[reason];
};

const eventFrom = ({ url, etag, ics }: RemoteEvent, calendarId: string, id: string = crypto.randomUUID()): Event | null => {
  const details = readEvent(ics);
  return details && { ...details, id, calendarId, ics, url, etag };
};

async function syncCalendar(calendar: Calendar, login: Login, tag: string): Promise<void> {
  // Nothing in it was changed since.
  if (tag && tag === calendar.tag) return;
  const since = Date.now() - BACK * DAY;
  const there = await versions(calendar.url, login, since);
  const here = new Map(store.eventsOf(calendar.id).map((event) => [event.url, event]));
  const wanted = [...there].filter(([url, etag]) => !etag || here.get(url)?.etag !== etag).map(([url]) => url);
  // What the server does not name is either older than asked for, or gone.
  const gone = [...here.values()].filter((event) => !there.has(event.url) && occurrences(event, since, since + FAR).some(({ end }) => end > since + DAY));
  const fetched = await fetchEvents(calendar.url, login, wanted);
  const save = fetched.flatMap((one) => eventFrom(one, calendar.id, here.get(one.url)?.id) ?? []);
  const now = store.calendar(calendar.id);
  if (!now) return; // the account was removed meanwhile
  await store.change({ events: { save, remove: gone.map(({ id }) => id) }, calendars: { save: [{ ...now, tag }] } });
}

async function syncAccount(account: Account): Promise<void> {
  const found = await calendarsIn(account.home, account);
  if (!store.account(account.id)) return;
  const own = store.calendars().filter(({ accountId }) => accountId === account.id);
  const used = store.calendars().map(({ colour }) => colour);
  const save = found.map(({ url, name, writable }): Calendar => {
    const known = own.find((one) => one.url === url);
    if (known) return { ...known, name, writable };
    const colour = nextColour(used);
    used.push(colour);
    return { id: crypto.randomUUID(), accountId: account.id, name, colour, shown: true, writable, url, tag: '' };
  });
  const gone = own.filter(({ url }) => !found.some((one) => one.url === url));
  await store.change({
    calendars: { save, remove: gone.map(({ id }) => id) },
    events: { remove: gone.flatMap(({ id }) => store.eventsOf(id).map((event) => event.id)) },
  });
  for (const one of found) await syncCalendar(save.find(({ url }) => url === one.url)!, account, one.tag);
}

export const remoteAccounts = (): Account[] => store.accounts().filter(({ kind }) => kind !== 'local');

let running: Promise<Trouble | null> | null = null;
export const syncing = (): boolean => running !== null;

/** Asks all accounts for news. Never fails: the first thing that went wrong is its answer, and stands with the account. */
export function sync(): Promise<Trouble | null> {
  running ??= (async () => {
    const stops = [stayAwake('cpu', 5 * 60_000), stayAwake('wifi', 5 * 60_000)];
    let first: Trouble | null = null;
    for (const account of remoteAccounts()) {
      let error: Trouble | null = null;
      try {
        await syncAccount(account);
      } catch (problem) {
        const reason = reasonOf(problem);
        console.warn(`An account cannot be synchronized: ${String(problem)}`);
        error = reason === 'changed' ? 'other' : reason;
      }
      first ??= error;
      const now = store.account(account.id);
      // Without a connection nothing is wrong with the account.
      if (now && now.error !== error && error !== 'offline') await store.change({ accounts: { save: [{ ...now, error }] } });
    }
    for (const stop of stops) stop();
    return first;
  })().finally(() => (running = null));
  return running;
}

/** Tries an account, and keeps it when it works. With its first events, as far as they come. */
export async function connect(wanted: Pick<Account, 'kind' | 'url' | 'user' | 'password'>, before?: Account): Promise<Account> {
  if (!navigator.onLine) throw new Wrong('offline');
  const home = await findHome(wanted.url, wanted);
  const account: Account = { id: before?.id ?? crypto.randomUUID(), error: null, home, ...wanted };
  // Another server has other calendars, and none of the ones that are here.
  if (before && before.home !== home) await store.removeAccount(before.id);
  await store.change({ accounts: { save: [account] } });
  return account;
}

/** Whether the same user of the same server is there already. */
export const isKnown = (url: string, user: string, but?: string): boolean => remoteAccounts().some((one) => one.id !== but && one.url === url && one.user === user);

// ---- Changing events -------------------------------------------------------------------------------------------------

const loginFor = (calendarId: string): Account | null => {
  const account = store.account(store.calendar(calendarId)?.accountId ?? '');
  return account && account.kind !== 'local' ? account : null;
};

/** What the server now has, which may differ from what was sent. */
async function again(event: Event, account: Account, calendar: Calendar): Promise<Event> {
  const [now] = await fetchEvents(calendar.url, account, [event.url]).catch(() => []);
  return (now && eventFrom(now, calendar.id, event.id)) ?? event;
}

/** Saves an event, a new one (`before` is null) or a changed one: first on the server, when it belongs to an account. */
export async function saveEvent(details: Details, calendarId: string, before: Event | null): Promise<Event> {
  const id = before?.id ?? crypto.randomUUID();
  const account = loginFor(calendarId);
  let event: Event = { ...details, id, calendarId, ics: '', url: '', etag: '', repeats: false };
  if (account) {
    if (!navigator.onLine) throw new Wrong('offline');
    const calendar = store.calendar(calendarId)!;
    const url = before?.url || new URL(`${id}.ics`, calendar.url.replace(/\/?$/, '/')).href;
    const ics = writeEvent(details, id, before?.ics);
    try {
      const etag = await putEvent(url, account, ics, before ? before.etag : null);
      event = { ...event, ics, url, etag };
      if (!etag) event = await again(event, account, calendar);
    } catch (error) {
      // The other version is what everyone else sees, so it comes here.
      if (before && reasonOf(error) === 'changed') await store.change({ events: { save: [await again(before, account, calendar)] } });
      throw error;
    }
  }
  await store.change({ events: { save: [event] } });
  return event;
}

export async function removeEvent(event: Event): Promise<void> {
  const account = loginFor(event.calendarId);
  if (account) {
    if (!navigator.onLine) throw new Wrong('offline');
    await deleteEvent(event.url, account, event.etag);
  }
  await store.change({ events: { remove: [event.id] } });
}

/** Whether an event may be changed here: its calendar allows it, and it does not repeat. */
export const mayChange = (event: Event): boolean => !event.repeats && !!store.calendar(event.calendarId)?.writable;
