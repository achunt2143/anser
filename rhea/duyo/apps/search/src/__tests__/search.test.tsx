import { act, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { kept } from '#kit/db.js';
import { pretendActivity, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open, settle, tap, texts } from '#kit/test/open.js';

import { addressOf } from '../engines.js';
import { history, iconOf, matching, topSites } from '../places.js';
import { dressUp, PLACES, pretendEngine } from '../pretend.js';
import '../views/Results.js';
import '../views/Start.js';

let phone: PretendPhone;
let dressed: ReturnType<typeof dressUp>;
let asked: string[];
const opened = vi.fn();
beforeEach(async () => {
  phone = pretendPhone();
  phone.setSetting('search.suggestions.enabled', true);
  dressed = dressUp(phone);
  asked = pretendEngine();
  opened.mockReset();
  vi.stubGlobal('open', opened);
  Object.assign(URL, { createObjectURL: () => 'blob:', revokeObjectURL: () => {} });
  await kept.set('suggestions-asked', false);
  await kept.set('shouldSuppressPrivateDialog', false);
});

const type = async (input: string, more: object = {}, ms = 480) => {
  act(() => dressed.port.say({ action: 'change', input, ...more }));
  await settle(ms);
};
const begin = async () => {
  const result = open({ kind: 'Search.Results' });
  await settle(10);
  return result;
};
const names = () => texts('.search-thing-name');
const words = () => texts('[data-duyo-kind="Search.Words"] .rhea-item-title');
const pages = () => texts('[data-duyo-kind="Search.Place"] .rhea-item-title');

it('tells an address from words to search for', () => {
  const addresses = { 'example.org': 'http://example.org', ' https://example.org/a b ': 'https://example.org/a b', 'localhost:8080/x': 'http://localhost:8080/x', localhost: 'http://localhost', '192.168.1.1': 'http://192.168.1.1', 'about:config': 'about:config', 'example.org?q=a b': 'http://example.org?q=a b' };
  for (const [typed, address] of Object.entries(addresses)) expect([typed, addressOf(typed)]).toEqual([typed, address]);
  for (const typed of ['feathers', 'what is example.org', 'pi 3.14', '3.5', '?example.org', 'why. because', 'note: buy milk', 'really.', 'javascript:alert(1)', 'http://', '']) expect([typed, addressOf(typed)]).toEqual([typed, null]);
});

it('finds apps, sites and pages by a part of their name, and keeps to itself what nobody opens', async () => {
  await begin();
  await type('m');
  expect(names()).toEqual(['Music', 'Messages', 'Camera']);
  await type('o');
  expect(names()).toEqual(['Phone', 'Contacts']);
  await type('wea');
  expect([names(), pages()]).toEqual([['Weather'], ['Weather']]);
  await type('keyboard');
  expect(names()).toEqual([]);
  // One page of each site, the most used; not what was cleared, and not the system's.
  await type('e');
  expect(pages()).toEqual(['Example', 'Feather - Wikipedia', 'Weather']);
  await type('sett');
  await act(async () => document.querySelector<HTMLElement>('.search-thing')!.click());
  await type('contacts');
  await tap('Contacts');
  expect(dressed.apps.map(({ launched }) => launched)).toEqual([[''], [], ['contacts'], [], [], []]);
});

it('asks the search engine only when nothing more is typed, and never for an address, from a private window or when it may not', async () => {
  await begin();
  await type('fea', {}, 100);
  await type('feather');
  expect(asked).toEqual(['https://www.google.com/complete/search?q=feather&client=firefox']);
  expect(words()).toEqual(['feather', 'feather pictures', 'feather meaning']);
  await type('example.org');
  await type('secret', { isPrivateBrowser: true });
  expect([asked.length, words()]).toEqual([1, ['secret']]);
  phone.setSetting('search.suggestions.enabled', false);
  await type('quiet');
  expect([asked.length, words()]).toEqual([1, ['quiet']]);
});

it('sends nothing before the question is answered with yes, and gives the address bar its cursor back', async () => {
  phone.setSetting('search.suggestions.enabled', undefined);
  await begin();
  await type('feather');
  act(() => dressed.port.say({ action: 'submit', input: 'feather' })); // that is no answer
  await type('feathers');
  expect([asked, words()]).toEqual([[], ['feathers']]);
  await tap('Yes');
  await settle(20);
  expect(phone.ports['search-results']!.sent).toEqual([{ action: 'focus' }]);
  expect(phone.settings['search.suggestions.enabled']).toBe(true);
  expect([asked.length, words()[0]]).toEqual([1, 'feathers']);
  await type('feather');
  expect([asked.length, screen.queryByRole('button', { name: 'Yes' })]).toEqual([2, null]);
});

it('does not ask again after a no', async () => {
  phone.setSetting('search.suggestions.enabled', undefined);
  await begin();
  await type('feather');
  await tap('No');
  await type('feathers');
  expect([asked, phone.settings['search.suggestions.enabled'], screen.queryByRole('button', { name: 'Yes' })]).toEqual([[], false, null]);
});

it('opens addresses, and searches for the rest with the engine that was chosen', async () => {
  await begin();
  act(() => dressed.port.say({ action: 'submit', input: 'example.org' }));
  act(() => dressed.port.say({ action: 'submit', input: 'red & blue' }));
  await type('feather');
  await tap('Google search');
  await tap('DuckDuckGo');
  await settle(20);
  expect(phone.settings['search.provider']).toBe('ddg');
  expect(asked.at(-1)).toContain('duckduckgo.com');
  await tap('feather meaning');
  phone.send('activity', pretendActivity('search', { keyword: 'from an app' }));
  await settle(10);
  expect(opened.mock.calls).toEqual([
    ['http://example.org', '_blank', 'remote=true'],
    ['https://www.google.com/search?q=red%20%26%20blue', '_blank', 'remote=true'],
    ['https://duckduckgo.com/?t=ffos&q=feather%20meaning', '_blank', 'remote=true'],
    ['https://duckduckgo.com/?t=ffos&q=from%20an%20app', '_blank', 'remote=true'],
  ]);
});

it('forgets what was found when the address bar is closed', async () => {
  await begin();
  await type('feather');
  act(() => dressed.port.say({ action: 'clear' }));
  await settle(10);
  expect([names(), words(), pages()]).toEqual([[], [], []]);
});

it('sorts the history by days and months', () => {
  const now = new Date(2026, 11, 28, 15);
  const at = (year: number, month: number, day: number, url = `https://a${year}-${month}-${day}.example/`) => ({ url, visits: [new Date(year, month, day, 12).getTime()] });
  const rows = history([at(2025, 10, 3), at(2026, 11, 28), at(2026, 11, 27), at(2026, 11, 23), at(2026, 11, 2), at(2026, 10, 30), at(2026, 10, 1)], 20, now);
  expect(rows.map(({ heading, place }) => heading ?? place!.url)).toEqual([
    'Today', 'https://a2026-11-28.example/', 'Yesterday', 'https://a2026-11-27.example/', 'Last 7 days', 'https://a2026-11-23.example/',
    'This month', 'https://a2026-11-2.example/', 'November', 'https://a2026-10-30.example/', 'https://a2026-10-1.example/', 'November 2025', 'https://a2025-10-3.example/',
  ]);
  expect(topSites(PLACES()).map(({ title }) => title)).toEqual(['Example', 'Feather - Wikipedia', 'Example: the news', 'Weather']);
  expect(matching(PLACES(), 'NEWS')).toHaveLength(1);
});

it('takes the icon a page names, nearest to the size, or the one of its site', () => {
  expect(iconOf({ url: 'https://a.example/x/y', icons: { small: { sizes: ['16x16 32x32'] }, right: { sizes: ['96x96'] }, large: { sizes: ['512x512'] } } })).toBe('right');
  expect(iconOf({ url: 'https://a.example/x/y', icons: { only: {} } })).toBe('only');
  expect(iconOf({ url: 'https://a.example/x/y' })).toBe('https://a.example/favicon.ico');
  expect(iconOf({ url: 'about:config' })).toBeNull();
});

it('begins a window with the sites opened most and the pages visited last, and follows them', async () => {
  open({ kind: 'Search.Start' });
  await settle(40);
  expect(texts('.search-site-name')).toEqual(['Example', 'Feather - Wikipedia', 'Example: the news', 'Weather']);
  expect(pages()).toEqual(['Example', 'Feather - Wikipedia', 'Example: the news', 'Weather']);
  const [store] = await (navigator as unknown as { getDataStores(name: string): Promise<Array<{ put(value: object, id: string): Promise<unknown>; clear(): Promise<void> }>> }).getDataStores('places');
  await act(async () => void (await store!.put({ url: 'https://new.example/', title: 'New', frecency: 99, visits: [Date.now()] }, 'https://new.example/')));
  await settle(40);
  expect([texts('.search-site-name')[0], pages()[0]]).toEqual(['New', 'New']);
  await act(async () => void (await store!.clear()));
  await settle(40);
  expect(texts('.rhea-empty-title')).toEqual(['No pages yet']);
});

it('explains a private window until it is told not to', async () => {
  const first = open({ kind: 'Search.Start', hidden: true });
  await settle(40);
  await act(async () => screen.getByRole('checkbox').click());
  await tap('OK');
  expect(screen.queryByRole('checkbox')).toBeNull();
  await settle(20);
  first.unmount();
  open({ kind: 'Search.Start', hidden: true });
  await settle(40);
  expect(screen.queryByRole('checkbox')).toBeNull();
});
