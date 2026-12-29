import { activity, answer, followStore, onActivity, onMessage, phone, settings, type Request } from '#kit';
import { kept } from '#kit/db.js';
import { view, type Component } from '@duyojs/duyo';

import { addressOf, choose, followEngines, searchAddress, suggestions, type Engine, type Engines } from '../engines.js';
import { matching, openPage, type Place } from '../places.js';
import { called, things, type Thing } from '../things.js';
import spec from './Results.view.json';
import type { CodeBehind } from './Results.view.gen.js';
import './rows.js';

interface Port {
  postMessage(message: object): void;
  start?(): void;
  onmessage: ((event: { data: Said }) => void) | null;
}

/** What the system says of its address bar, which lies above this page. */
interface Said {
  action: string;
  input?: string;
  isPrivateBrowser?: boolean;
}

/** So long nothing more was typed, before the words go to the search engine. */
const PAUSE = 400;
const ASKED = 'suggestions-asked';

/** index.html: what there is for the words in the address bar. */
export default view(spec, {
  create() {
    this.inherited();
    this.typed = '';
    this.found = { things: (): Thing[] => [], places: new Map<number | string, Place>() };
    void things().then((all) => this.now({ things: all }));
    void followStore<Place>('places').then((places) => this.now({ places }));
    this.onDestroy(followEngines((engines) => this.engineIs(engines)));
    this.onDestroy(() => clearTimeout(this.waiting as number));
    void this.connect();
    onActivity<{ keyword: string }>(({ source }) => this.submit(source.data.keyword));
    const connected = () => this.$.offline.setShowing(!navigator.onLine);
    for (const type of ['online', 'offline']) window.addEventListener(type, connected);
    this.onDestroy(() => ['online', 'offline'].forEach((type) => window.removeEventListener(type, connected)));
    connected();
    // Who moves the page has finished typing: the keyboard goes.
    window.addEventListener('touchmove', () => window.focus(), { passive: true });
  },
  now(found: object) {
    Object.assign(this.found as object, found);
    if (this.typed) this.look();
  },
  async connect() {
    onMessage<{ keyword: string; port: Port }>('connection', ({ keyword, port }) => {
      if (keyword !== 'search') return;
      port.onmessage = ({ data }) => this.heard(data);
      port.start?.();
    });
    const self = await answer(phone<{ mozApps: { getSelf(): Request<{ connect(name: string): Promise<Port[]> }> } }>().mozApps.getSelf());
    [this.bar] = await self.connect('search-results').catch(() => []);
  },
  heard({ action, input = '', isPrivateBrowser = false }: Said) {
    if (action === 'change') this.change(input, isPrivateBrowser);
    else if (action === 'submit') this.submit(input);
    else if (action === 'clear') this.clear();
  },
  change(input: string, secret: boolean) {
    clearTimeout(this.waiting as number);
    this.typed = input.trim();
    if (!this.typed) return this.clear();
    this.$.found.setShowing(true);
    this.look();
    // What others searched for is asked for only once nothing more is typed, and never from a private window.
    this.$.words.setItems([{ id: this.typed }]);
    this.asks = !secret && !addressOf(this.typed as string);
    this.waiting = setTimeout(() => void this.suggest(), PAUSE);
  },
  /** What the phone itself has. */
  look() {
    const { things: all, places } = this.found as { things: () => Thing[]; places: Map<string, Place> };
    const apps = called(all(), this.typed as string);
    const pages = matching(places.values(), this.typed as string);
    this.$.things.setItems(apps);
    this.$.places.setItems(pages);
    for (const part of [this.$.things, this.$.thingsTitle]) part.setShowing(apps.length > 0);
    for (const part of [this.$.places, this.$.placesTitle]) part.setShowing(pages.length > 0);
  },
  async suggest() {
    const { typed, engine } = this as unknown as { typed: string; engine?: Engine };
    if (!typed || !engine || !this.asks || !navigator.onLine) return;
    if (!(await settings.get('search.suggestions.enabled', false))) {
      if (typed.length > 2 && !(await kept.get(ASKED, false)) && typed === this.typed) this.$.notice.setShowing(true);
      return;
    }
    const list = await suggestions(engine, typed).catch(() => []);
    if (this.destroyed || typed !== this.typed || engine !== this.engine) return;
    this.$.words.setItems([...new Set([typed, ...list])].map((id) => ({ id })));
  },
  clear() {
    clearTimeout(this.waiting as number);
    this.typed = '';
    for (const list of [this.$.things, this.$.places, this.$.words]) list.setItems([]);
    this.$.notice.setShowing(false);
    this.$.found.setShowing(false);
  },
  submit(input: string) {
    this.$.notice.setShowing(false); // no answer: it asks again another time
    const address = addressOf(input);
    if (address) return openPage(address);
    if (input.trim()) this.search(input.trim());
  },
  search(words: string) {
    const go = () => openPage(searchAddress(this.engine as Engine, words));
    if (this.engine) go();
    else this.afterwards = go; // the first moments after the start
  },
  engineIs({ all, chosen }: Engines) {
    this.engine = all[chosen];
    this.$.engineName.setContent(`${all[chosen]!.title} search`);
    this.$.engines.setOptions(Object.entries(all).map(([value, { title }]) => ({ value, label: title })));
    (this.afterwards as (() => void) | undefined)?.();
    this.afterwards = undefined;
    if (this.typed) void this.suggest();
  },
  async answered(wanted: boolean) {
    this.$.notice.setShowing(false);
    (this.bar as Port | undefined)?.postMessage({ action: 'focus' });
    await Promise.all([kept.set(ASKED, true), settings.set({ 'search.suggestions.enabled': wanted })]);
    if (wanted && !this.destroyed) await this.suggest();
  },
  suggestionsWanted() {
    void this.answered(true);
    return true;
  },
  suggestionsRefused() {
    void this.answered(false);
    return true;
  },
  offlineTapped() {
    void activity('configure', { target: 'device', section: 'root', filterBy: 'connectivity' }).catch(() => {});
    return true;
  },
  thingOpened(_sender: Component, { value }: Record<string, unknown>) {
    (value as Thing).open();
    return true;
  },
  placeTapped(sender) {
    openPage((sender.get('item') as Place).url);
    return true;
  },
  wordsTapped(sender) {
    this.search((sender.get('item') as { id: string }).id);
    return true;
  },
  engineTapped() {
    this.$.engines.setOpen(true);
    return true;
  },
  engineChosen(_sender: Component, { value }: Record<string, unknown>) {
    void choose(String(value));
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
