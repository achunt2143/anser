import { wait } from '#kit/db.js';

/** The stars and counts that Gaia's Music kept, for the songs that are still there. Its database stays as it is. */
export async function oldMarks(): Promise<Map<string, { rated?: number; played?: number }>> {
  const marks = new Map<string, { rated?: number; played?: number }>();
  try {
    const name = 'MediaDB/music/';
    if (!(await indexedDB.databases()).some((one) => one.name === name)) return marks;
    const db = await wait(indexedDB.open(name));
    try {
      const all = await wait<Array<{ name: string; metadata?: { rated?: number; played?: number } }>>(db.transaction('files').objectStore('files').getAll());
      for (const { name: song, metadata: { rated, played } = {} } of all) if (rated || played) marks.set(song, { ...(rated ? { rated } : {}), ...(played ? { played } : {}) });
    } finally {
      db.close();
    }
  } catch (error) {
    console.warn(`Old ratings are not read: ${String(error)}`);
  }
  return marks;
}
