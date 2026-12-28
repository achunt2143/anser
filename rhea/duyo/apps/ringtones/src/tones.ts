import { answer, files, settings, storage } from '#kit';
import { openDb, wait } from '#kit/db.js';

import { BUILT_IN } from './built-in.js';

/**
 * Ringtones and alerts from three places: the ones that come with the phone, the ones made from music (the database of
 * Gaia's app), and files in the folders Ringtones and Notifications.
 */
export type ToneKind = 'ringtone' | 'alerttone';

export interface Tone {
  /** `builtin:ringtone/ringer_zen`, `custom:3`, `sdcard:Ringtones/x.ogg` or `none:none`. The system keeps it, too. */
  id: string;
  kind: ToneKind;
  name: string;
  /** The key of its name in Gaia's texts, for the ones that come with the phone. */
  l10nID?: string;
  detail?: string;
  /** An address or the data; `null` is silence. */
  sound: string | Blob | null;
  remove?: () => Promise<void>;
}

const FOLDERS = { ringtone: 'ringtones', alerttone: 'notifications' } as const;
const CARD_FOLDERS = { ringtone: 'Ringtones', alerttone: 'Notifications' } as const;

export const builtIn = (kind: ToneKind): Tone[] =>
  BUILT_IN[kind].map(([file, l10nID, name]) => ({
    id: `builtin:${kind}/${file.replace(/\.\w+$/, '')}`,
    kind,
    name,
    l10nID,
    sound: `/shared/resources/media/${FOLDERS[kind]}/${file}`,
  }));

export const NONE: Tone = { id: 'none:none', kind: 'ringtone', name: 'None', l10nID: 'ringtone-none', sound: null };

// ---- Made by the user

interface Kept {
  name: string;
  subtitle: string;
  blob: Blob;
  /** Tells tones of the same name apart: `Song (2)`. */
  uniqueNum: number;
  isExplicitNum?: boolean;
}

const STORE = 'ringtones';
let opened: Promise<IDBDatabase> | undefined;
const store = async (mode: IDBTransactionMode) => {
  opened ??= openDb('customTones', 1, (db) => {
    const made = db.createObjectStore(STORE, { autoIncrement: true });
    made.createIndex('fullname', ['name', 'subtitle', 'uniqueNum'], { unique: false });
  });
  return (await opened).transaction(STORE, mode).objectStore(STORE);
};

const fromKept = (kept: Kept, key: IDBValidKey): Tone => ({
  id: `custom:${String(key)}`,
  kind: 'ringtone',
  name: Number(kept.uniqueNum) || kept.isExplicitNum ? `${kept.name} (${kept.uniqueNum})` : kept.name,
  ...(kept.subtitle ? { detail: kept.subtitle } : {}),
  sound: kept.blob,
  remove: async () => void (await wait((await store('readwrite')).delete(key))),
});

async function made(): Promise<Tone[]> {
  const all = await store('readonly');
  const [keys, values] = await Promise.all([wait(all.getAllKeys()), wait(all.getAll() as IDBRequest<Kept[]>)]);
  return values.map((kept, index) => fromKept(kept, keys[index]!));
}

export async function create(name: string, subtitle: string, blob: Blob): Promise<Tone> {
  const numbered = /^(.*) \((\d+)\)$/.exec(name);
  const kept: Kept = { name: numbered?.[1] ?? name, subtitle, blob, uniqueNum: Number(numbered?.[2] ?? 0), ...(numbered ? { isExplicitNum: true } : {}) };
  const same = await wait((await store('readonly')).index('fullname').getAll(IDBKeyRange.bound([kept.name, subtitle, 0], [kept.name, subtitle, Infinity])) as IDBRequest<Kept[]>);
  const taken = new Set(same.map(({ uniqueNum }) => Number(uniqueNum)));
  while (taken.has(kept.uniqueNum)) kept.uniqueNum++;
  return fromKept(kept, await wait((await store('readwrite')).add(kept)));
}

// ---- Files

const onCard = async (kind: ToneKind): Promise<Tone[]> =>
  (await files('music', CARD_FOLDERS[kind]))
    .filter(({ name }) => !name.split('/').some((part) => part.startsWith('.')))
    .map((file) => ({
      id: `sdcard:${file.name}`,
      kind,
      name: file.name.split('/').pop()!.replace(/\.\w+$/, ''),
      detail: 'SD Card',
      sound: file,
      remove: () => answer(storage('music').delete(file.name)),
    }));

const byName = (a: Tone, b: Tone) => a.name.localeCompare(b.name) || (a.detail ?? '').localeCompare(b.detail ?? '');

export interface Section {
  title: string;
  tones: Tone[];
}

const NAMES = { ringtone: 'Ringtones', alerttone: 'Alerts' };

/** Every section there is, for these kinds in this order. */
export async function sections(kinds: ToneKind[], withNone = false): Promise<Section[]> {
  const all = await Promise.all(
    kinds.map(async (kind, index) => [
      { title: `Anser ${NAMES[kind]}`, tones: [...(withNone && index === 0 ? [NONE] : []), ...builtIn(kind).sort(byName)] },
      { title: `My ${NAMES[kind]}`, tones: [...(kind === 'ringtone' ? await made() : []), ...(await onCard(kind).catch(() => []))].sort(byName) },
    ]),
  );
  return all.flat().filter(({ tones }) => tones.length > 0);
}

// ---- What the phone uses

const SETTINGS = { ringtone: 'dialer.ringtone', alerttone: 'notification.ringtone' } as const;

export const blobOf = async ({ sound }: Tone): Promise<Blob | null> =>
  typeof sound === 'string' ? new Blob([await (await fetch(sound)).arrayBuffer()], { type: 'audio/ogg' }) : sound;

export async function use(kind: ToneKind, tone: Tone): Promise<void> {
  const base = SETTINGS[kind];
  await settings.set({ [base]: await blobOf(tone), [`${base}.name`]: tone.l10nID ? { l10nID: tone.l10nID } : tone.name, [`${base}.id`]: tone.id });
}

/** What the phone uses it for now. */
export async function usedAs(tone: Tone): Promise<ToneKind[]> {
  const kinds: ToneKind[] = ['ringtone', 'alerttone'];
  const ids = await Promise.all(kinds.map((kind) => settings.get(`${SETTINGS[kind]}.id`, '')));
  return kinds.filter((_, index) => ids[index] === tone.id);
}

/** Removes it, and has the phone use its own tone again where it used this one. */
export async function forget(tone: Tone): Promise<void> {
  const uses = await usedAs(tone);
  await tone.remove!();
  for (const kind of uses) {
    const id = await settings.get(`${SETTINGS[kind]}.default.id`, '');
    await use(kind, builtIn(kind).find((one) => one.id === id) ?? builtIn(kind)[0]!);
  }
}
