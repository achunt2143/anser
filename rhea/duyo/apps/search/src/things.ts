import { apps, followStore, installedApps, settings, type AppManifest, type InstalledApp } from '#kit';

import { iconOf, openPage, shortAddress } from './places.js';

/** What is on Home and can be found by its name: an app, a part of one, or a site. */
export interface Thing {
  id: string;
  name: string;
  /** Of a site. */
  address?: string;
  open(): void;
  icon(): Promise<Blob | string | null>;
}

interface Bookmark {
  url: string;
  name?: string;
  icon?: string;
}

/** Apps that nobody opens. */
const HIDDEN = ['system', 'input', 'homescreen', 'search', 'theme', 'addon', 'langpack'];

const nameOf = (manifest: AppManifest): string => manifest.locales?.[navigator.language]?.name ?? manifest.short_name ?? manifest.name;

function partsOf(app: InstalledApp, without: string[]): Thing[] {
  const { manifest } = app;
  if (HIDDEN.includes(manifest.role ?? '')) return [];
  const parts: Array<[string | undefined, AppManifest]> = manifest.entry_points ? Object.entries(manifest.entry_points) : [[undefined, manifest]];
  return parts
    .filter(([, part]) => !without.includes(part.launch_path ?? ''))
    .map(([entry, part]) => ({
      id: `${app.manifestURL} ${entry ?? ''}`,
      name: nameOf(part),
      open: () => void app.launch(entry),
      icon: () => apps().getIcon(app, 126, entry).catch(() => null),
    }));
}

/** Everything that can be opened, kept in step with what is installed and what is put on Home. */
export async function things(): Promise<() => Thing[]> {
  let list: Thing[] = [];
  const without = await settings.get<string[]>('app.launch_path.blacklist', []);
  const read = async () => void (list = (await installedApps()).flatMap((app) => partsOf(app, without)));
  for (const type of ['install', 'uninstall']) apps().addEventListener(type, () => void read());
  const [bookmarks] = await Promise.all([followStore<Bookmark>('bookmarks_store'), read()]);
  const site = ({ url, name, icon }: Bookmark): Thing => ({ id: url, address: url, name: name || url, open: () => openPage(url), icon: () => Promise.resolve(icon || iconOf({ url })) });
  return () => [...list, ...[...bookmarks.values()].map(site)];
}

/** Those with the words in their name: first where it begins with them, then where one of its words does. */
export function called(list: Thing[], words: string, most = 4): Thing[] {
  const wanted = words.trim().toLowerCase();
  const rank = ({ name, address = '' }: Thing) => {
    const known = name.toLowerCase();
    if (known.startsWith(wanted)) return 0;
    if (known.includes(` ${wanted}`)) return 1;
    return known.includes(wanted) || (address && shortAddress(address).startsWith(wanted)) ? 2 : 3;
  };
  return list
    .map((thing) => ({ thing, at: rank(thing) }))
    .filter(({ at }) => at < 3)
    .sort((a, b) => a.at - b.at)
    .map(({ thing }) => thing)
    .slice(0, most);
}
