/** IndexedDB with promises, as much of it as the apps need. */

export const wait = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export function openDb(name: string, version: number, upgrade: (db: IDBDatabase, transaction: IDBTransaction, from: number) => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = (event) => upgrade(request.result, request.transaction!, event.oldVersion);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Small things by name, in the place where Gaia's apps keep theirs (shared/js/async_storage.js). */
const names = () =>
  openDb('asyncStorage', 1, (db) => {
    if (!db.objectStoreNames.contains('keyvaluepairs')) db.createObjectStore('keyvaluepairs');
  });
let opened: Promise<IDBDatabase> | undefined;
const pairs = async (mode: IDBTransactionMode) => (await (opened ??= names())).transaction('keyvaluepairs', mode).objectStore('keyvaluepairs');

export const kept = {
  get: async <T>(name: string, fallback: T): Promise<T> => ((await wait((await pairs('readonly')).get(name))) as T | undefined | null) ?? fallback,
  set: async (name: string, value: unknown): Promise<void> => void (await wait((await pairs('readwrite')).put(value, name))),
};
