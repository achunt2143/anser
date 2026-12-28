import { dataStore } from '#kit';

/** A site on Home (the data store `bookmarks_store`, which Home and the browser read). Its `id` is its address. */
export interface Bookmark {
  id: string;
  url: string;
  name: string;
  icon?: string;
}

const store = async () => {
  const found = await dataStore('bookmarks_store');
  if (!found) throw new Error('The bookmarks cannot be reached');
  return found;
};

export const get = async (url: string): Promise<Bookmark | null> => ((await (await store()).get(url)) as Bookmark | undefined) ?? null;

export async function save(bookmark: Omit<Bookmark, 'id'>): Promise<void> {
  const known = await get(bookmark.url);
  const value = { ...bookmark, id: bookmark.url };
  await (known ? (await store()).put(value, bookmark.url) : (await store()).add(value, bookmark.url));
}

export const remove = async (url: string): Promise<unknown> => (await store()).remove(url);
