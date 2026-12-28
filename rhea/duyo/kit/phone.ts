/**
 * What the apps ask of the phone. Anser gives every page Firefox OS's own interfaces (rhea/compat), which answer with
 * events; this puts promises and types on the ones the apps use, and nothing else. Where they are missing, in an
 * ordinary browser and in the tests, `pretend.ts` stands in.
 */

export interface Request<T> extends EventTarget {
  result: T;
  error: { name: string; message?: string } | null;
  then: Promise<T>['then'];
  onsuccess: ((event: Event) => void) | null;
  onerror: ((event: Event) => void) | null;
}

interface Settings {
  createLock(): { get(name: string): Request<Record<string, unknown>>; set(values: Record<string, unknown>): Request<void> };
  addObserver(name: string, callback: (event: { settingName: string; settingValue: unknown }) => void): void;
  removeObserver(name: string, callback: (event: { settingName: string; settingValue: unknown }) => void): void;
}

export interface DataStore extends EventTarget {
  readonly name: string;
  readonly owner: string;
  get(id: number | string): Promise<unknown>;
  put(value: unknown, id?: number | string): Promise<number | string>;
  add(value: unknown, id?: number | string): Promise<number | string>;
  remove(id: number | string): Promise<boolean>;
  clear(): Promise<void>;
  getLength(): Promise<number>;
  sync(): { next(): Promise<{ operation: 'add' | 'update' | 'remove' | 'clear' | 'done'; id: number | string; data: unknown }> };
}

export interface PhoneNavigator {
  mozSettings: Settings;
  mozAlarms: {
    add(date: Date, respectTimezone: 'honorTimezone' | 'ignoreTimezone', data: unknown): Request<number>;
    remove(id: number): void;
    getAll(): Request<Array<{ id: number; date: Date; data: unknown }>>;
  };
  mozHour12: boolean;
  mozAudioChannelManager: EventTarget & { volumeControlChannel: string; headphones: boolean };
  mozSetMessageHandler(name: string, handler: ((message: never) => void) | null): void;
  mozHasPendingMessage(name: string): boolean;
  getDataStores(name: string): Promise<DataStore[]>;
  requestWakeLock(topic: string): { unlock(): void };
}

/** `navigator`, as Anser has it. An interface that only some apps use is named where it is used: `phone<{...}>()`. */
export const phone = <More = unknown>(): PhoneNavigator & More & Navigator => navigator as never;

/** A request of the phone as an ordinary promise. */
export const answer = <T>(request: Request<T>): Promise<T> => new Promise((resolve, reject) => void request.then(resolve, reject));

// ---- Settings: kept by the system, shared by all apps ---------------------------------------------------------------

export const settings = {
  async get<T>(name: string, fallback: T): Promise<T> {
    try {
      const value = (await answer(phone().mozSettings.createLock().get(name)))[name];
      return value === undefined || value === null ? fallback : (value as T);
    } catch {
      return fallback;
    }
  },
  set: (values: Record<string, unknown>): Promise<void> => answer(phone().mozSettings.createLock().set(values)),
  /** Calls back with the value now and whenever it changes. Returns how to stop. */
  watch<T>(name: string, fallback: T, callback: (value: T) => void): () => void {
    let changed = false;
    let over = false;
    const heard = ({ settingValue }: { settingValue: unknown }) => {
      changed = true;
      callback((settingValue ?? fallback) as T);
    };
    phone().mozSettings.addObserver(name, heard);
    // What it was asked for is old news if it changed in the meantime.
    void settings.get(name, fallback).then((value) => !changed && !over && callback(value));
    return () => {
      over = true;
      phone().mozSettings.removeObserver(name, heard);
    };
  },
};

// ---- The system's messages, and activities: what one app asks of another ---------------------------------------------

export const onMessage = <T>(name: string, handler: (message: T) => void): void => phone().mozSetMessageHandler(name, handler as (message: never) => void);

export interface Activity<Data = Record<string, unknown>> {
  source: { name: string; data: Data };
  postResult(value: unknown): void;
  postError(reason: string): void;
}

/** Asks another app for something: `activity('pick', { type: 'image/*' })`. Fails when the user goes back. */
export const activity = <T>(name: string, data: Record<string, unknown>): Promise<T> =>
  answer(new (window as unknown as { MozActivity: new (options: object) => Request<T> }).MozActivity({ name, data }));

/** What other apps ask for. Its answers can be taken out of the activity (`const { postResult } = activity`). */
export const onActivity = <Data>(handler: (activity: Activity<Data>) => void): void =>
  onMessage<Activity<Data>>('activity', (activity) =>
    handler({ source: activity.source, postResult: (value) => activity.postResult(value), postError: (reason) => activity.postError(reason) }),
  );

/** Whether the app was opened for this, before its message is there. */
export const openedFor = (name: string): boolean => {
  try {
    return phone().mozHasPendingMessage(name);
  } catch {
    return false;
  }
};

// ---- Awake -----------------------------------------------------------------------------------------------------------

/** Keeps the phone (`cpu`), its screen (`screen`), its connection (`wifi`) or the app itself (`high-priority`) awake until the function it returns is called, or for `most` ms. */
export function stayAwake(topic: 'cpu' | 'screen' | 'wifi' | 'high-priority', most?: number): () => void {
  let lock: { unlock(): void } | null = null;
  try {
    lock = phone().requestWakeLock(topic);
  } catch {
    // Without it the phone may sleep, which is no reason to fail.
  }
  const timer = most === undefined ? undefined : setTimeout(() => release(), most);
  const release = () => {
    clearTimeout(timer);
    lock?.unlock();
    lock = null;
  };
  return release;
}

// ---- Time -----------------------------------------------------------------------------------------------------------

/** Whether the phone writes 7:00 PM or 19:00. */
export const hour12 = (): boolean => phone().mozHour12;

/** `7:05 PM` or `19:05`. */
export const timeText = (date: Date): string => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: hour12() });

/** Tells when the clock was set, the time zone changed, or how the time is written. Returns how to stop. */
export function onTimeChange(callback: () => void): () => void {
  window.addEventListener('moztimechange', callback);
  return () => window.removeEventListener('moztimechange', callback);
}

/** Tells when the app comes into view and goes out of it. Returns how to stop. */
export function onShown(callback: (shown: boolean) => void): () => void {
  const changed = () => callback(document.visibilityState === 'visible');
  document.addEventListener('visibilitychange', changed);
  return () => document.removeEventListener('visibilitychange', changed);
}

// ---- Sound ----------------------------------------------------------------------------------------------------------

/** Which volume the volume buttons change while the app is in front. */
export const volumeButtonsFor = (channel: 'normal' | 'content' | 'alarm' | 'notification' | 'ringer' | 'telephony'): void => {
  phone().mozAudioChannelManager.volumeControlChannel = channel;
};

/** Plays a file in one of the phone's kinds of sound, each of which has its own volume. Returns how to stop it. */
export function playSound(source: string, channel: string, loop = false): () => void {
  const audio = new Audio();
  (audio as unknown as { mozAudioChannelType: string }).mozAudioChannelType = channel;
  audio.loop = loop;
  audio.src = source;
  audio.play().catch((error: unknown) => console.warn(`${source} does not play: ${String(error)}`));
  return () => {
    audio.pause();
    audio.removeAttribute('src');
  };
}

// ---- Data stores: lists that several apps share ----------------------------------------------------------------------

export const dataStore = async (name: string): Promise<DataStore | null> => (await phone().getDataStores(name))[0] ?? null;

/** All that is in it, in the order it was added. */
export async function everythingIn<T>(store: DataStore): Promise<Map<number | string, T>> {
  const all = new Map<number | string, T>();
  const cursor = store.sync();
  for (;;) {
    const { operation, id, data } = await cursor.next();
    if (operation === 'done') return all;
    if (operation === 'clear') all.clear();
    else if (operation === 'remove') all.delete(id);
    else all.set(id, data as T);
  }
}

/**
 * A store with all that is in it, kept in step with what other apps change there. `changed` is called after each change,
 * not for what was there at first.
 */
export async function followStore<T>(name: string, changed: () => void = () => {}): Promise<Map<number | string, T>> {
  const store = await dataStore(name);
  if (!store) return new Map();
  const news: Event[] = [];
  let all: Map<number | string, T> | null = null;
  const follow = async (event: Event) => {
    const { id, operation } = event as Event & { id: number | string; operation: string };
    if (operation === 'cleared') all!.clear();
    else {
      const value = operation === 'removed' ? undefined : await store.get(id);
      if (value === undefined) all!.delete(id);
      else all!.set(id, value as T);
    }
    changed();
  };
  store.addEventListener('change', (event) => (all ? void follow(event) : news.push(event)));
  all = await everythingIn<T>(store);
  for (const event of news) void follow(event);
  return all;
}

// ---- The apps there are ----------------------------------------------------------------------------------------------

export interface AppManifest {
  name: string;
  short_name?: string;
  role?: string;
  type?: string;
  launch_path?: string;
  icons?: Record<string, string>;
  locales?: Record<string, { name?: string }>;
  /** An app that is several to the user, as Phone and Contacts are one. */
  entry_points?: Record<string, AppManifest>;
  inputs?: Record<string, { name: string; types?: string[]; locales?: Record<string, { name?: string }> }>;
}

export interface InstalledApp {
  manifestURL: string;
  origin: string;
  manifest: AppManifest;
  launch(entry?: string): void;
}

interface Apps extends EventTarget {
  getAll(): PromiseLike<InstalledApp[]>;
  getIcon(app: InstalledApp, size: number, entry?: string): Promise<Blob>;
}

export const apps = (): Apps => phone<{ mozApps: { mgmt: Apps } }>().mozApps.mgmt;

export const installedApps = async (): Promise<InstalledApp[]> => [...(await apps().getAll())];

// ---- The web ---------------------------------------------------------------------------------------------------------

/** What a server answers, whichever site it belongs to. It gets no cookies. For apps that may do so (`systemXHR`). */
export const fetchJson = <T>(url: string, most = 10_000): Promise<T> =>
  new Promise((resolve, reject) => {
    const request = new (XMLHttpRequest as unknown as new (options: object) => XMLHttpRequest)({ mozSystem: true, mozAnon: true });
    request.open('GET', url);
    request.responseType = 'json';
    request.timeout = most;
    request.onload = () => (request.response === null ? reject(new Error(`${request.status}: no answer`)) : resolve(request.response as T));
    request.onerror = request.ontimeout = () => reject(new Error('The server cannot be reached'));
    request.send();
  });

// ---- Files -----------------------------------------------------------------------------------------------------------

export interface DeviceStorage extends EventTarget {
  get(name: string): Request<File>;
  addNamed(blob: Blob, name: string): Request<string>;
  delete(name: string): Request<void>;
  enumerate(prefix?: string): Request<File | null> & { continue(): void };
  freeSpace(): Request<number>;
}

export type FileKind = 'sdcard' | 'pictures' | 'videos' | 'music' | 'apps';

export const storage = (kind: FileKind): DeviceStorage => phone<{ getDeviceStorage(kind: string): DeviceStorage }>().getDeviceStorage(kind);

/** The phone's files of a kind, or of one of its folders. Their `name` is the whole path. A folder that is not there is empty. */
export const files = (kind: FileKind, folder?: string): Promise<File[]> =>
  new Promise((resolve, reject) => {
    const list: File[] = [];
    const cursor = storage(kind).enumerate(folder);
    cursor.onsuccess = () => {
      if (!cursor.result) return resolve(list);
      list.push(cursor.result);
      cursor.continue();
    };
    cursor.onerror = () => (['NotFoundError', 'TypeMismatchError'].includes(cursor.error?.name ?? '') ? resolve([]) : reject(cursor.error));
  });

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];
/** `1.5 MB` */
export function sizeText(bytes: number): string {
  let unit = 0;
  for (; bytes >= 1024 && unit < UNITS.length - 1; unit++) bytes /= 1024;
  return `${bytes.toFixed(unit && bytes < 100 ? 1 : 0)} ${UNITS[unit]}`;
}

/** `Today`, `Yesterday`, `Friday` for the last days, `Dec 3`, or `Dec 3, 2025` in another year. */
export function dayText(date: Date, now = new Date()): string {
  const start = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const days = Math.round((start(now) - start(date)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return date.toLocaleDateString(undefined, { weekday: 'long' });
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}
