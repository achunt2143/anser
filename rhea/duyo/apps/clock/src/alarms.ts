import { answer, phone, settings } from '#kit';
import { openDb, wait } from '#kit/db.js';

import { isOn, nextRing, SOUNDS, type Alarm, type Due } from './model.js';

/**
 * The alarms, and what the phone is asked to wake up for. They are kept in the database that Gaia's Clock made, in its
 * form, so that an alarm set there still rings.
 */

interface Kept {
  id?: number;
  registeredAlarms: { normal?: number; snooze?: number };
  repeat: Record<string, boolean>;
  hour: number;
  minute: number;
  label: string;
  sound: string | null;
  vibrate: boolean;
  snooze: number;
}

const fromKept = (kept: Kept): Alarm => ({
  id: kept.id!,
  hour: Number(kept.hour),
  minute: Number(kept.minute),
  label: kept.label,
  days: Object.keys(kept.repeat ?? {}).filter((day) => kept.repeat[day]).map(Number),
  sound: !kept.sound || kept.sound === '0' ? '' : SOUNDS.some(({ value }) => value === kept.sound) ? kept.sound : 'ac_awake.opus',
  vibrate: !!kept.vibrate,
  snooze: Number(kept.snooze) || 10,
  set: { ...kept.registeredAlarms },
});

const toKept = (alarm: Alarm): Kept => ({
  ...(alarm.id === undefined ? {} : { id: alarm.id }),
  registeredAlarms: alarm.set,
  repeat: Object.fromEntries(alarm.days.map((day) => [String(day), true])),
  hour: alarm.hour,
  minute: alarm.minute,
  label: alarm.label,
  sound: alarm.sound || null,
  vibrate: alarm.vibrate,
  snooze: alarm.snooze,
});

let opened: Promise<IDBDatabase> | undefined;
const store = async (mode: IDBTransactionMode) => {
  opened ??= openDb('alarms', 7, (db) => {
    if (!db.objectStoreNames.contains('alarms')) db.createObjectStore('alarms', { keyPath: 'id', autoIncrement: true });
  });
  return (await opened).transaction('alarms', mode).objectStore('alarms');
};

export const list = async (): Promise<Alarm[]> =>
  ((await wait((await store('readonly')).getAll())) as Kept[]).map(fromKept).sort((a, b) => a.hour - b.hour || a.minute - b.minute);

const get = async (id: number): Promise<Alarm | null> => {
  const kept = (await wait((await store('readonly')).get(id))) as Kept | undefined;
  return kept ? fromKept(kept) : null;
};

const put = async (alarm: Alarm): Promise<Alarm> => ({ ...alarm, id: (await wait((await store('readwrite')).put(toKept(alarm)))) as number });

type Kind = 'normal' | 'snooze';

/** Takes back what the phone was asked, and says what is left of it. */
function forget(alarm: Alarm, ...kinds: Kind[]): Alarm {
  const set = { ...alarm.set };
  for (const kind of kinds) {
    if (set[kind] !== undefined) phone().mozAlarms.remove(set[kind]);
    delete set[kind];
  }
  return { ...alarm, set };
}

/** Saves the alarm and has the phone wake up for it. It is saved first: the phone's message brings back its number. */
async function schedule(alarm: Alarm, kind: Kind, date: Date): Promise<Alarm> {
  const saved = await put(kind === 'normal' ? forget(alarm, 'normal', 'snooze') : forget(alarm, 'snooze'));
  const number = await answer(phone().mozAlarms.add(date, 'ignoreTimezone', { id: saved.id, type: kind }));
  return put({ ...saved, set: { ...saved.set, [kind]: number } });
}

/** Turns the alarm on, as it is now. */
export async function turnOn(alarm: Alarm): Promise<Alarm> {
  const saved = await schedule(alarm, 'normal', nextRing(alarm, new Date()));
  await tellPhone();
  return saved;
}

export async function turnOff(alarm: Alarm): Promise<Alarm> {
  const saved = await put(forget(alarm, 'normal', 'snooze'));
  await tellPhone();
  return saved;
}

export async function remove(alarm: Alarm): Promise<void> {
  forget(alarm, 'normal', 'snooze');
  if (alarm.id !== undefined) await wait((await store('readwrite')).delete(alarm.id));
  await tellPhone();
}

export async function snooze(id: number): Promise<void> {
  const alarm = await get(id);
  if (alarm) await schedule(alarm, 'snooze', new Date(Date.now() + alarm.snooze * 60_000));
  await tellPhone();
}

/** The phone woke up for an alarm: what is to ring. One that repeats is set for its next day. */
export async function due({ id, type }: { id: number; type: Kind }): Promise<Due | null> {
  const alarm = await get(id);
  if (!alarm) return null; // deleted in the same moment
  if (type === 'normal' && alarm.days.length) await schedule(alarm, 'normal', nextRing(alarm, new Date()));
  else await put({ ...alarm, set: { ...alarm.set, [type]: undefined } });
  await tellPhone();
  return { type: 'alarm', id, hour: alarm.hour, minute: alarm.minute, label: alarm.label, sound: alarm.sound, vibrate: alarm.vibrate };
}

/** The bell in the status bar, and the next alarm on the lock screen. */
async function tellPhone(): Promise<void> {
  const alarms = await list();
  await settings.set({ 'alarm.enabled': alarms.some(isOn) });
  const now = new Date();
  const [next] = alarms
    .filter(({ set }) => set.normal !== undefined)
    .map((alarm) => nextRing(alarm, now))
    .filter((date) => date.getTime() - now.getTime() <= 24 * 3600_000)
    .sort((a, b) => a.getTime() - b.getTime());
  const [shown] = await phone().getDataStores('alarms');
  const value = next ? { hour: String(next.getHours()), minute: String(next.getMinutes()).padStart(2, '0') } : {};
  await ((await shown?.getLength()) ? shown?.put(value, 1) : shown?.add(value));
}
