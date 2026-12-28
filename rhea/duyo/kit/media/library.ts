import { openDb, wait } from '../db.js';
import { answer, files, onShown, storage, type FileKind } from '../phone.js';

/** A file of the library, and what `read` found out about it. */
export interface Known<Info> {
  /** Its whole path, which no other file has. */
  name: string;
  kind: FileKind;
  type: string;
  size: number;
  /** When it was changed last, in ms. */
  date: number;
  info: Info;
}

/** As it is kept. A file that cannot be read is remembered, too, so that it is not tried again every time. */
type Kept<Info> = Omit<Known<Info>, 'info'> & { info: Info | null };

export interface LibraryOptions<Info> {
  /** The app's database. What `read` finds out changes with `version`, and everything is read anew. */
  name: string;
  version: number;
  kinds: FileKind[];
  /** Which files belong to it, by their path. */
  wanted?: (name: string, kind: FileKind) => boolean;
  /** Looks into a file: its size, a small picture of it, its title. `null` if it is broken. */
  read: (file: File, kind: FileKind) => Promise<Info | null>;
}

export interface Library<Info> {
  /** What is known now, the newest first. */
  readonly items: Array<Known<Info>>;
  /** `starting` until what was known last time is there, `looking` while files are searched and read, then `ready`. */
  readonly state: 'starting' | 'looking' | 'ready';
  /** Files that are still to be read. */
  readonly waiting: number;
  get(name: string): Known<Info> | undefined;
  file(name: string): Promise<File>;
  /** Changes what is known of a file, such as how often it was played. */
  update(name: string, info: Partial<Info>): void;
  /** Deletes the file itself. */
  remove(name: string): Promise<void>;
  /** Looks for new files now. */
  look(): Promise<void>;
  /** Calls back whenever something of this changed, at most a few times a second. Returns how to stop. */
  watch(callback: () => void): () => void;
  close(): void;
}

const TELL_MS = 250;

/**
 * The phone's pictures, videos or songs, with what is worth knowing about them. That takes a while to find out, so it is
 * kept, and only new files are read. It follows the files while the app runs, and looks again when it comes back.
 */
export function library<Info extends object>({ name: title, version, kinds, wanted = () => true, read }: LibraryOptions<Info>): Library<Info> {
  const known = new Map<string, Kept<Info>>();
  const queue = new Map<string, FileKind>();
  const heard = new Set<() => void>();
  let sorted: Array<Known<Info>> | null = null;
  let state: Library<Info>['state'] = 'starting';
  let looking = false;
  let reading = false;
  let closed = false;

  const db = openDb(`library-${title}`, version, (made) => {
    for (const store of made.objectStoreNames) made.deleteObjectStore(store);
    made.createObjectStore('files', { keyPath: 'name' });
  });
  // Another window of the app may need it in a newer form.
  void db.then((one) => (one.onversionchange = () => one.close()), () => {});
  const store = async (mode: IDBTransactionMode) => (await db).transaction('files', mode).objectStore('files');
  const keep = async (entry: Kept<Info>) => {
    known.set(entry.name, entry);
    try {
      await wait((await store('readwrite')).put(entry));
    } catch (error) {
      console.warn(`${entry.name} is not remembered: ${String(error)}`);
    }
  };
  const forget = async (name: string) => {
    known.delete(name);
    queue.delete(name);
    await wait((await store('readwrite')).delete(name));
  };

  let telling: ReturnType<typeof setTimeout> | undefined;
  let told = 0;
  const tellNow = () => {
    clearTimeout(telling);
    telling = undefined;
    told = Date.now();
    state = state === 'starting' ? 'starting' : looking || reading ? 'looking' : 'ready';
    if (!closed) for (const callback of [...heard]) callback();
  };
  const tell = () => {
    sorted = null;
    // The end is told at once, everything on the way there not more often than one can see.
    if (!looking && !reading) return tellNow();
    telling ??= setTimeout(tellNow, Math.max(0, told + TELL_MS - Date.now()));
  };

  const is = (entry: Kept<Info> | undefined, file: File) => !!entry && entry.size === file.size && entry.date === file.lastModified;

  /** Reads the files one after the other: several at once would need the memory of several. */
  async function work() {
    if (reading) return;
    reading = true;
    for (let next = queue.entries().next(); !next.done && !closed; next = queue.entries().next()) {
      const [name, kind] = next.value;
      queue.delete(name);
      try {
        const file = await answer(storage(kind).get(name));
        const old = known.get(name);
        if (is(old, file)) continue;
        const info = await read(file, kind).catch((error: unknown) => (console.warn(`${name}: ${String(error)}`), null));
        await keep({ name, kind, type: file.type, size: file.size, date: file.lastModified, info });
      } catch {
        // It is gone again.
        if (known.has(name)) await forget(name);
      }
      tell();
    }
    reading = false;
    tell();
  }

  async function look() {
    if (looking || closed) return;
    looking = true;
    await loaded;
    tell();
    const there = new Set<string>();
    const found: Array<[File, FileKind]> = [];
    for (const kind of kinds) {
      const list = await files(kind).catch((error: unknown) => (console.warn(`${kind}: ${String(error)}`), null));
      // Nothing is forgotten because the card could not be read.
      if (!list) for (const { name, kind: of } of known.values()) of === kind && there.add(name);
      for (const file of list ?? []) {
        if (!wanted(file.name, kind)) continue;
        there.add(file.name);
        if (!is(known.get(file.name), file)) found.push([file, kind]);
      }
    }
    for (const name of [...known.keys()]) if (!there.has(name)) await forget(name);
    // The newest first: they are the ones that are looked for.
    found.sort(([a], [b]) => b.lastModified - a.lastModified);
    for (const [file, kind] of found) queue.set(file.name, kind);
    looking = false;
    await work();
  }

  const loaded = (async () => {
    try {
      for (const entry of await wait<Array<Kept<Info>>>((await store('readonly')).getAll())) known.set(entry.name, entry);
    } catch (error) {
      console.warn(`${title}: nothing is remembered: ${String(error)}`);
    }
    state = 'looking';
  })();

  const changes = kinds.map((kind) => {
    const place = storage(kind);
    const changed = (event: Event) => {
      const { path, reason } = event as Event & { path: string; reason: string };
      if (!wanted(path, kind)) return;
      if (reason === 'deleted') return void (known.has(path) && forget(path).then(tell));
      queue.set(path, kind);
      void loaded.then(work);
    };
    place.addEventListener('change', changed);
    return () => place.removeEventListener('change', changed);
  });
  const shown = onShown((visible) => visible && void look());
  void look();

  return {
    get items() {
      return (sorted ??= ([...known.values()].filter(({ info }) => info) as Array<Known<Info>>).sort((a, b) => b.date - a.date || (a.name < b.name ? 1 : -1)));
    },
    get state() {
      return state;
    },
    get waiting() {
      return queue.size + (reading ? 1 : 0);
    },
    get: (name) => {
      const entry = known.get(name);
      return entry?.info ? (entry as Known<Info>) : undefined;
    },
    file: async (name) => {
      const kind = known.get(name)?.kind ?? kinds[0]!;
      return answer(storage(kind).get(name));
    },
    update(name, info) {
      const entry = known.get(name);
      if (!entry?.info) return;
      void keep({ ...entry, info: { ...entry.info, ...info } });
      tell();
    },
    async remove(name) {
      const entry = known.get(name);
      await answer(storage(entry?.kind ?? kinds[0]!).delete(name));
      await forget(name);
      tell();
    },
    look,
    watch(callback) {
      heard.add(callback);
      return () => void heard.delete(callback);
    },
    close() {
      closed = true;
      clearTimeout(telling);
      shown();
      for (const stop of changes) stop();
      void db.then((one) => one.close());
    },
  };
}

/** The name without its folders and its ending: `Holiday 1` */
export const plainName = (path: string): string => path.slice(path.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
export const fileName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** `December 2026` */
export const monthText = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

/** Puts what belongs to the same month together, in the order it comes in. */
export function byMonth<T extends { date: number }>(items: T[]): Array<{ id: string; title: string; items: T[] }> {
  const months: Array<{ id: string; title: string; items: T[] }> = [];
  for (const item of items) {
    const day = new Date(item.date);
    const id = `${day.getFullYear()}-${day.getMonth()}`;
    if (months.at(-1)?.id !== id) months.push({ id, title: monthText(item.date), items: [] });
    months.at(-1)!.items.push(item);
  }
  return months;
}

/** `3:05`, or `1:03:05` */
export function lengthText(seconds: number): string {
  const all = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const [hours, minutes, rest] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  const two = (value: number) => String(value).padStart(2, '0');
  return hours ? `${hours}:${two(minutes)}:${two(rest)}` : `${minutes}:${two(rest)}`;
}
