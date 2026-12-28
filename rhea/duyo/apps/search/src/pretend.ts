import { pretendPort, pretendWhereNeeded, type PretendPhone } from '#kit/pretend.js';

import type { Place } from './places.js';

const DAY = 86_400_000;

/** Pages that were visited, and what is on Home. */
export const PLACES = (now = Date.now()): Place[] => [
  { url: 'https://example.org/', title: 'Example', frecency: 9, visits: [now - 1000, now - 3 * DAY], icons: {} },
  { url: 'https://example.org/news', title: 'Example: the news', frecency: 4, visits: [now - 2 * DAY], icons: {} },
  { url: 'https://en.wikipedia.org/wiki/Feather', title: 'Feather - Wikipedia', frecency: 7, visits: [now - DAY], icons: { 'https://en.wikipedia.org/static/apple-touch/wikipedia.png': { sizes: ['160x160'] } } },
  { url: 'https://weather.example/', title: 'Weather', frecency: 2, visits: [now - 40 * DAY] },
  { url: 'https://cleared.example/', title: 'Cleared', frecency: 5, visited: now, visits: [] },
  { url: 'app://settings.gaiamobile.org/index.html', title: 'Settings', frecency: 50, visits: [now] },
];

const app = (name: string, more: object = {}) => ({ manifestURL: `app://${name.toLowerCase()}.gaiamobile.org/manifest.webapp`, origin: `app://${name.toLowerCase()}.gaiamobile.org`, manifest: { name, ...more }, launched: [] as string[] });

export function dressUp(phone: PretendPhone) {
  phone.stores.set('places', new Map(PLACES().map((place) => [place.url, place])));
  phone.stores.set('bookmarks_store', new Map([['https://weather.example/', { url: 'https://weather.example/', name: 'Weather' }]]));
  const apps = [
    app('Settings'),
    app('Keyboard', { role: 'input' }),
    app('Communications', { entry_points: { dialer: { name: 'Phone', launch_path: '/dialer/' }, contacts: { name: 'Contacts', launch_path: '/contacts/' } } }),
    app('Music'),
    app('Messages'),
    app('Camera'),
  ].map((one) => Object.assign(one, { launch: (entry = '') => void one.launched.push(entry) }));
  const mgmt = Object.assign(new EventTarget(), {
    getAll: () => Promise.resolve(apps),
    getIcon: ({ manifest: { name } }: { manifest: { name: string } }) => {
      const hue = (name.charCodeAt(0) * 47 + name.length * 31) % 360;
      return Promise.resolve(new Blob([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle cx="4.500" cy="4.500" r="4.500" fill="hsl(${hue} 70% 50%)"/></svg>`], { type: 'image/svg+xml' }));
    },
  });
  Object.assign((navigator as unknown as { mozApps: object }).mozApps, { mgmt });
  const port = pretendPort();
  phone.send('connection', { keyword: 'search', port });
  return { apps, mgmt, port };
}

/** A search engine that answers with the words it was asked for. */
export function pretendEngine(list = (words: string) => [`${words} pictures`, `${words} meaning`]) {
  const asked: string[] = [];
  class Request {
    timeout = 0;
    responseType = '';
    response: unknown = null;
    onload: (() => void) | null = null;
    open(_method: string, url: string) {
      asked.push(url);
      const words = [...new URL(url).searchParams.values()].find((value) => !['firefox', 'fxjson', 'list'].includes(value))!;
      this.response = [words, list(words)];
    }
    send() {
      setTimeout(() => this.onload?.());
    }
  }
  Object.assign(window, { XMLHttpRequest: Request });
  return asked;
}

export function pretendWeb(): void {
  const phone = pretendWhereNeeded();
  if (!phone) return;
  const { port } = dressUp(phone);
  pretendEngine();
  // `?words` is what is typed.
  const words = new URLSearchParams(location.search).get('words');
  if (words) setTimeout(() => port.say({ action: 'change', input: words }), 300);
}
