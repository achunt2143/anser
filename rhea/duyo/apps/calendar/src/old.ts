import { wait } from '#kit/db.js';

import { COLOURS, LOCAL, MORNING, type Account, type Calendar, type Event } from './model.js';
import type { Wishes } from './store.js';

/**
 * What Gaia's Calendar kept, for the one time it is taken over. Its database stays as it is. Accounts with Google are
 * left behind, because their sign-in belonged to Mozilla and is gone; the events of the others come from their servers.
 */

interface OldTime {
  utc: number | string;
  offset: number | string;
  tzid?: string;
  isDate?: boolean;
}
interface OldAccount {
  _id: string | number;
  providerType: string;
  preset?: string;
  domain?: string;
  entrypoint?: string;
  user?: string;
  password?: string;
  calendarHome?: string;
  oauth?: unknown;
}
interface OldCalendar {
  _id: string | number;
  accountId: string | number;
  localDisplayed?: boolean;
  color?: string;
  remote: { name?: string; url?: string; color?: string; privilegeSet?: string[] };
}
interface OldEvent {
  _id: string | number;
  calendarId: string | number;
  remote: { title?: string; description?: string; location?: string; start: OldTime; end: OldTime; alarms?: Array<{ trigger: number | string }> };
}
const OLD_LOCAL = 'local-first';

/** Opens a database only when it is there: to ask for one makes it. */
const openOld = (name: string) =>
  new Promise<IDBDatabase | null>((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onupgradeneeded = () => request.transaction!.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = (event) => {
      event.preventDefault();
      if (request.error?.name === 'AbortError') resolve(null);
      else reject(request.error);
    };
  });

export async function oldCalendar() {
  const db = await openOld('b2g-calendar');
  if (!db) return null;
  try {
    const all = async <T>(name: string): Promise<T[]> => (db.objectStoreNames.contains(name) ? ((await wait(db.transaction(name).objectStore(name).getAll())) as T[]) : []);
    const accounts = (await all<OldAccount>('accounts')).filter((one) => one.providerType === 'Caldav' && !one.oauth && one.domain);
    const calendars = await all<OldCalendar>('calendars');
    const events = await all<OldEvent>('events');
    const settings = Object.fromEntries((await all<{ _id: string; value: unknown }>('settings')).map(({ _id, value }) => [_id, value]));

    const reminder = (name: string, usual: number) => (name in settings ? (typeof settings[name] === 'number' || /^-?\d+$/.test(String(settings[name])) ? Number(settings[name]) : null) : usual);
    const wishes: Partial<Wishes> = { timed: reminder('standardAlarmDefault', -300), wholeDay: reminder('alldayAlarmDefault', MORNING), every: reminder('syncFrequency', 15) };
    return {
      wishes,
      localShown: calendars.find(({ _id }) => _id === OLD_LOCAL)?.localDisplayed ?? true,
      accounts: accounts.map((one): Account => ({
        id: `old-${one._id}`,
        kind: one.preset === 'yahoo' ? 'yahoo' : 'caldav',
        url: `${one.domain}${one.entrypoint ?? '/'}`,
        user: one.user ?? '',
        password: one.password ?? '',
        home: one.calendarHome ? new URL(one.calendarHome, one.domain).href : '',
        error: null,
      })),
      calendars: accounts.flatMap((account) =>
        calendars
          .filter(({ accountId, remote }) => String(accountId) === String(account._id) && remote.url)
          .map((one, at): Calendar => ({
            id: `old-${one._id}`,
            accountId: `old-${account._id}`,
            name: one.remote.name ?? '',
            colour: one.color ?? one.remote.color?.slice(0, 7) ?? COLOURS[at % COLOURS.length]!,
            shown: one.localDisplayed ?? true,
            writable: one.remote.privilegeSet?.includes('write-content') ?? true,
            url: new URL(one.remote.url!, account.domain).href,
            tag: '',
          })),
      ),
      events: events
        .filter(({ calendarId }) => calendarId === OLD_LOCAL)
        .map(({ _id, remote }): Event => {
          const allDay = !!remote.start.isDate;
          // `utc` is the time on the wall; a floating one is the phone's own.
          const time = ({ utc, offset, tzid }: OldTime): number => {
            if (allDay) return Number(utc);
            if (tzid !== 'floating') return Number(utc) - Number(offset);
            const wall = new Date(Number(utc));
            return new Date(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate(), wall.getUTCHours(), wall.getUTCMinutes()).getTime();
          };
          return {
            id: `old-${_id}`,
            calendarId: LOCAL,
            title: remote.title ?? '',
            place: remote.location ?? '',
            notes: remote.description ?? '',
            allDay,
            start: time(remote.start),
            end: time(remote.end),
            reminders: (remote.alarms ?? []).map(({ trigger }) => Number(trigger)).filter((one) => !Number.isNaN(one)),
            ics: '',
            url: '',
            etag: '',
            repeats: false,
          };
        }),
    };
  } finally {
    db.close();
  }
}
