/** A page that was visited, as the system notes it in the data store `places`. */
export interface Place {
  url: string;
  title?: string;
  /** The icons it names, by address. */
  icons?: Record<string, { sizes?: string[] }>;
  /** How often and how lately it was visited, as one number. */
  frecency?: number;
  visited?: number;
  /** One time for each day, the latest first. None are left once the history was cleared. */
  visits?: number[];
  screenshot?: string | Blob | null;
  tile?: string;
}

export const lastVisit = ({ visited = 0, visits }: Place): number => (visits ? Math.max(0, ...visits) : visited);

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

/** An address as people write it: `example.org/news`. */
export const shortAddress = (url: string): string => url.replace(/^[a-z]+:\/\/(www\.)?/i, '').toLowerCase();

/** Where Anser's own apps live, all beside this one: `.localhost:8081`. */
const own = location.host.replace(/^[^.]*/, '');
const isApp = (url: string): boolean => /^(app|about):/.test(url) || (!!own && URL.canParse(url) && new URL(url).host.endsWith(own));

/** Pages of the web that were visited; the system notes some of its own, too. */
const visited = (places: Iterable<Place>): Place[] => [...places].filter((place) => lastVisit(place) > 0 && !isApp(place.url));

const byUse = (a: Place, b: Place) => (b.frecency ?? 0) - (a.frecency ?? 0);

/** The pages that are opened most. */
export const topSites = (places: Iterable<Place>, most = 6): Place[] => visited(places).sort(byUse).slice(0, most);

/** Pages with these words in their name or address, one of each site. */
export function matching(places: Iterable<Place>, words: string, most = 4): Place[] {
  const wanted = words.trim().toLowerCase();
  const seen = new Set<string>();
  return visited(places)
    .filter(({ title = '', url }) => title.toLowerCase().includes(wanted) || shortAddress(url).includes(wanted))
    .sort(byUse)
    .filter(({ url }) => !seen.has(hostOf(url)) && seen.add(hostOf(url)))
    .slice(0, most);
}

/** A row of the history: a page, or the days that follow. */
export interface Visit {
  id: string;
  heading?: string;
  place?: Place;
}

/** The pages that were visited last, under the days when they were. */
export function history(places: Iterable<Place>, most = 20, now = new Date()): Visit[] {
  const day = (back: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).getTime();
  const when = (time: number): string => {
    const date = new Date(time);
    if (time >= day(-1)) return 'Future'; // the clock was wrong then, or is now
    if (time >= day(0)) return 'Today';
    if (time >= day(1)) return 'Yesterday';
    if (time >= day(6)) return 'Last 7 days';
    const month = date.toLocaleDateString(undefined, { month: 'long' });
    if (date.getFullYear() !== now.getFullYear()) return `${month} ${date.getFullYear()}`;
    return date.getMonth() === now.getMonth() ? 'This month' : month;
  };
  const rows: Visit[] = [];
  let above = '';
  for (const place of visited(places).sort((a, b) => lastVisit(b) - lastVisit(a)).slice(0, most)) {
    const heading = when(lastVisit(place));
    if (heading !== above) rows.push({ id: `heading ${heading}`, heading });
    above = heading;
    rows.push({ id: place.url, place });
  }
  return rows;
}

/** The address of a page's icon that is nearest to a size, or where sites without a word about it have theirs. */
export function iconOf({ url, icons }: Pick<Place, 'url' | 'icons'>, size = 88): string | null {
  const named = Object.entries(icons ?? {}).map(([address, { sizes = [] }]) => {
    const known = sizes.flatMap((text) => String(text).split(/\s+/)).map((text) => (text === 'any' ? size : parseInt(text, 10))).filter((one) => one > 0);
    return { address, off: known.length ? Math.min(...known.map((one) => Math.abs(one - size))) : Infinity };
  });
  const best = named.sort((a, b) => a.off - b.off)[0]?.address;
  if (best) return best;
  return /^https?:/.test(url) && URL.canParse(url) ? new URL('/favicon.ico', url).href : null;
}

export const nameOf = ({ title, url }: Place): string => title || url;
/** Stands in for an icon that is not there. */
export const letterOf = ({ url }: Pick<Place, 'url'>): string => hostOf(url).replace(/^(www|m)\./, '').charAt(0).toUpperCase() || '#';

export const openPage = (url: string): void => void window.open(url, '_blank', 'remote=true');
