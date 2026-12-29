import { openDb, wait } from '#kit/db.js';

import type { StoredWapMessage } from './parse.js';

const DB_NAME = 'wappush';
const DB_VERSION = 2;
const MESSAGES = 'message';
const VIEWED = 'viewed';

export type PutOutcome =
  | { status: 'new'; message: StoredWapMessage; deleted: StoredWapMessage[] }
  | { status: 'update'; message: StoredWapMessage; deleted: StoredWapMessage[] }
  | { status: 'discard'; deleted: StoredWapMessage[] };

let opened: Promise<IDBDatabase> | null = null;
const memMessages = new Map<string, StoredWapMessage>();
const memViewed = new Set<string>();
let hydrated = false;

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

async function openAndHydrate(): Promise<IDBDatabase> {
  const database = await openDb(DB_NAME, DB_VERSION, (upgradeDb, _tx, from) => {
    if (from < 1) {
      const store = upgradeDb.createObjectStore(MESSAGES, { keyPath: 'timestamp' });
      store.createIndex('id', 'id', { unique: false });
    }
    if (from < 2 && !upgradeDb.objectStoreNames.contains(VIEWED)) {
      upgradeDb.createObjectStore(VIEWED, { keyPath: 'timestamp' });
    }
  });

  const viewed = (await wait(
    database.transaction(VIEWED, 'readonly').objectStore(VIEWED).getAll(),
  )) as StoredWapMessage[];
  if (viewed.length) {
    const tx = database.transaction([MESSAGES, VIEWED], 'readwrite');
    const finish = done(tx);
    for (const item of viewed) {
      tx.objectStore(MESSAGES).delete(item.timestamp);
      tx.objectStore(VIEWED).delete(item.timestamp);
      memMessages.delete(item.timestamp);
      memViewed.delete(item.timestamp);
    }
    await finish;
  }

  if (!hydrated) {
    const stored = (await wait(
      database.transaction(MESSAGES, 'readonly').objectStore(MESSAGES).getAll(),
    )) as StoredWapMessage[];
    for (const item of stored) {
      if (!memMessages.has(item.timestamp)) memMessages.set(item.timestamp, structuredClone(item));
    }
    hydrated = true;
  }
  return database;
}

export function db(): Promise<IDBDatabase> {
  if (!opened) opened = openAndHydrate();
  return opened;
}

/** Writes a change. Without a database, what is in memory has to do. */
function syncIdb(action: (database: IDBDatabase) => Promise<void>): Promise<void> {
  return db().then(action).catch(() => undefined);
}

/** Forgets everything but the database, as when the app is started anew. */
export async function resetDbConnection(): Promise<void> {
  memMessages.clear();
  memViewed.clear();
  if (opened) {
    const database = await opened.catch(() => null);
    database?.close();
  }
  opened = null;
  hydrated = false;
}

/** Stores a WAP Push message following WAP-167 6.2 out-of-order and delete rules. */
export async function putMessage(incoming: StoredWapMessage): Promise<PutOutcome> {
  // The app is started anew for each message: what came before is only in the database.
  await db().catch(() => undefined);
  const message = structuredClone(incoming);

  if (!message.id) {
    memMessages.set(message.timestamp, message);
    await syncIdb(async (database) => {
      const tx = database.transaction(MESSAGES, 'readwrite');
      const finish = done(tx);
      tx.objectStore(MESSAGES).put(message);
      await finish;
    });
    return { status: 'new', message: structuredClone(message), deleted: [] };
  }

  const sameId = [...memMessages.values()].filter((entry) => entry.id === message.id);

  if (!message.created) {
    if (message.action === 'delete') {
      for (const old of sameId) {
        memMessages.delete(old.timestamp);
        memViewed.delete(old.timestamp);
      }
      await syncIdb(async (database) => {
        const tx = database.transaction([MESSAGES, VIEWED], 'readwrite');
        const finish = done(tx);
        for (const old of sameId) {
          tx.objectStore(MESSAGES).delete(old.timestamp);
          tx.objectStore(VIEWED).delete(old.timestamp);
        }
        await finish;
      });
      return { status: 'discard', deleted: sameId };
    }
    memMessages.set(message.timestamp, message);
    await syncIdb(async (database) => {
      const tx = database.transaction(MESSAGES, 'readwrite');
      const finish = done(tx);
      tx.objectStore(MESSAGES).put(message);
      await finish;
    });
    return { status: 'new', message: structuredClone(message), deleted: [] };
  }

  const existing = sameId.find((entry) => entry.created !== undefined);
  if (existing && existing.created !== undefined) {
    if (existing.created < message.created) {
      memMessages.delete(existing.timestamp);
      memViewed.delete(existing.timestamp);
      message.timestamp = existing.timestamp;
      if (message.action === 'delete') {
        await syncIdb(async (database) => {
          const tx = database.transaction([MESSAGES, VIEWED], 'readwrite');
          const finish = done(tx);
          tx.objectStore(MESSAGES).delete(existing.timestamp);
          tx.objectStore(VIEWED).delete(existing.timestamp);
          await finish;
        });
        return { status: 'discard', deleted: [existing] };
      }
      memMessages.set(message.timestamp, message);
      await syncIdb(async (database) => {
        const tx = database.transaction(MESSAGES, 'readwrite');
        const finish = done(tx);
        tx.objectStore(MESSAGES).put(message);
        await finish;
      });
      return { status: 'update', message: structuredClone(message), deleted: [] };
    }
    return { status: 'discard', deleted: [] };
  }

  if (message.action === 'delete') {
    for (const old of sameId) {
      memMessages.delete(old.timestamp);
      memViewed.delete(old.timestamp);
    }
    await syncIdb(async (database) => {
      const tx = database.transaction([MESSAGES, VIEWED], 'readwrite');
      const finish = done(tx);
      for (const old of sameId) {
        tx.objectStore(MESSAGES).delete(old.timestamp);
        tx.objectStore(VIEWED).delete(old.timestamp);
      }
      await finish;
    });
    return { status: 'discard', deleted: sameId };
  }

  memMessages.set(message.timestamp, message);
  await syncIdb(async (database) => {
    const tx = database.transaction(MESSAGES, 'readwrite');
    const finish = done(tx);
    tx.objectStore(MESSAGES).put(message);
    await finish;
  });
  return { status: 'new', message: structuredClone(message), deleted: [] };
}

/** Loads a stored message; non-provisioning messages are marked viewed for removal on next startup. */
export async function retrieveMessage(timestamp: string): Promise<StoredWapMessage> {
  const key = String(timestamp);
  if (!memMessages.has(key) && !hydrated) await db().catch(() => undefined);
  const found = memMessages.get(key);
  if (!found) throw new Error(`Message with id ${timestamp} not found`);
  if (found.type !== 'text/vnd.wap.connectivity-xml') {
    memViewed.add(key);
    void syncIdb(async (database) => {
      const tx = database.transaction(VIEWED, 'readwrite');
      const finish = done(tx);
      tx.objectStore(VIEWED).put(found);
      await finish;
    });
  }
  return structuredClone(found);
}

export async function deleteByTimestamp(timestamp: string): Promise<StoredWapMessage | undefined> {
  const key = String(timestamp);
  const found = memMessages.get(key);
  memMessages.delete(key);
  memViewed.delete(key);
  await syncIdb(async (database) => {
    const tx = database.transaction([MESSAGES, VIEWED], 'readwrite');
    const finish = done(tx);
    tx.objectStore(MESSAGES).delete(key);
    tx.objectStore(VIEWED).delete(key);
    await finish;
  });
  return found ? structuredClone(found) : undefined;
}

export async function clearMessages(): Promise<void> {
  memMessages.clear();
  memViewed.clear();
  const database = await db().catch(() => null);
  if (!database) return;
  const tx = database.transaction([MESSAGES, VIEWED], 'readwrite');
  const finish = done(tx);
  tx.objectStore(MESSAGES).clear();
  tx.objectStore(VIEWED).clear();
  await finish;
}
