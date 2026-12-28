import { dataStore } from '#kit';
import { kept } from '#kit/db.js';

/** The two people to call in an emergency. The phone's emergency screen reads them from the data store. */
interface Place {
  id?: string | null;
  active: boolean;
}

const KEY = 'ice-contacts';

export async function emergencyContacts(): Promise<[string | null, string | null]> {
  const places = await kept.get<Place[]>(KEY, []);
  const at = (index: number) => (places[index]?.active && places[index]?.id) || null;
  return [at(0), at(1)];
}

export async function setEmergencyContact(place: 0 | 1, id: string | null): Promise<void> {
  const ids = await emergencyContacts();
  ids[place] = id;
  await kept.set(KEY, ids.map((one): Place => ({ id: one, active: !!one })));
  await (await dataStore('ice_contacts'))?.put(ids.filter(Boolean), 'ICE_CONTACTS');
}

/** For a contact that was deleted, or merged into another one, which takes its place. */
export async function replaceEmergencyContact(id: string, by: string | null = null): Promise<void> {
  const ids = await emergencyContacts();
  for (const place of [0, 1] as const) if (ids[place] === id) await setEmergencyContact(place, by && !ids.includes(by) ? by : null);
}
