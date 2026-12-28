import { openDb, wait } from '#kit/db.js';
import { digitsOf } from '#kit/contacts.js';

/** The calls that were made and missed, in the database Gaia's Phone had, so that none is lost. */
export type Direction = 'incoming' | 'dialing';

/** Calls of one day with one number, all of one kind. */
export interface Group {
  /** Midnight of the day, the number, the direction, and `connected` when an incoming one was answered. */
  id: [number, string, Direction] | [number, string, Direction, 'connected'];
  number: string;
  serviceId: number;
  lastEntryDate: number;
  retryCount: number;
  emergency: boolean;
  voicemail: boolean;
  /** The latest first; the duration in ms. */
  calls: Array<{ date: number; duration: number }>;
}

export interface Ended {
  number: string;
  secondNumber?: string;
  serviceId: number;
  duration: number;
  direction: 'incoming' | 'outgoing';
  emergency?: boolean;
  hangUpLocal?: boolean;
}

const STORE = 'dialerGroups';
/** More than the last calls are of no use, and make the list slow. */
const MOST = 200;

let db: Promise<IDBDatabase> | null = null;
const open = (): Promise<IDBDatabase> =>
  (db ??= openDb('dialerRecents', 6, (made, transaction, from) => {
    if (from < 6 && made.objectStoreNames.contains('dialerRecents')) made.deleteObjectStore('dialerRecents');
    const store = made.objectStoreNames.contains(STORE) ? transaction.objectStore(STORE) : made.createObjectStore(STORE, { keyPath: 'id' });
    for (const index of ['number', 'contactId', 'lastEntryDate']) if (!store.indexNames.contains(index)) store.createIndex(index, index);
  }));
const store = async (mode: IDBTransactionMode): Promise<IDBObjectStore> => (await open()).transaction(STORE, mode).objectStore(STORE);

const midnight = (time: number): number => new Date(time).setHours(0, 0, 0, 0);

export const missed = ({ id }: Group): boolean => id[2] === 'incoming' && id[3] !== 'connected';
export const outgoing = ({ id }: Group): boolean => id[2] === 'dialing';

/** The latest first. */
export const allGroups = async (): Promise<Group[]> => ((await wait((await store('readonly')).getAll())) as Group[]).sort((a, b) => b.lastEntryDate - a.lastEntryDate);

export async function addCall(ended: Ended, voicemail = false, now = Date.now()): Promise<Group> {
  const { number = '', serviceId, duration, direction, emergency = false } = ended;
  const incoming = direction === 'incoming';
  const date = now - Number(duration);
  const day = midnight(date);
  const id: Group['id'] = incoming ? (duration > 0 ? [day, number, 'incoming', 'connected'] : [day, number, 'incoming']) : [day, number, 'dialing'];
  const groups = await store('readwrite');
  const known = (await wait(groups.get(id))) as Group | undefined;
  const group: Group = {
    ...(known ?? { id, number }),
    number,
    serviceId,
    emergency,
    voicemail,
    lastEntryDate: Math.max(date, known?.lastEntryDate ?? 0),
    retryCount: (known?.retryCount ?? 0) + 1,
    calls: [{ date, duration }, ...(known?.calls ?? [])],
  };
  await wait(groups.put(group));
  const over = (await wait(groups.count())) - MOST;
  if (over > 0) for (const old of (await allGroups()).slice(-over)) await wait((await store('readwrite')).delete(old.id));
  return group;
}

export async function deleteGroups(gone: Group[]): Promise<void> {
  const groups = await store('readwrite');
  await Promise.all(gone.map(({ id }) => wait(groups.delete(id))));
}

/** The number that was called last, or the one `back` before it. */
export async function lastDialled(back = 1): Promise<string | null> {
  const numbers = (await allGroups()).filter((group) => outgoing(group) && digitsOf(group.number));
  return numbers[back - 1]?.number ?? null;
}
