import { dataOf, type Stack } from '#kit';
import type { ShelfPart } from '#kit/media/index.js';
import { view, type Component } from '@duyojs/duyo';

import { Player } from '../player.js';
import { albumItem, albums, artistItem, artistOf, artists, byLetter, byTitle, contains, PLAYLISTS, playlist, songItem, songs, type Album, type Artist, type Playlist, type Song, type Songs } from '../songs.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';
import type { Group } from './List.js';
import './List.js';
import './Now.js';

const PAGES = ['home', 'playlists', 'artists', 'albums', 'songs'] as const;

/** Every song on the phone: by album, by who sings, by name, and in lists that make themselves. */
export default view(spec, {
  create() {
    this.inherited();
    this.library = songs();
    this.player = new Player(this.library as Songs);
    this.tab = 0;
    this.searching = false;
    this.wanted = '';
    const player = this.player as Player;
    player.anything = () => (this.library as Songs).items.map(({ name }) => name);
    player.onfailed = (name) => this.$.toast.say(`${(this.library as Songs).get(name)?.info.title ?? 'A song'} cannot be played.`);
    void player.connect();
    this.$.playlists.createComponents(
      [{ id: 'shuffle', title: 'Shuffle all', icon: 'shuffle' }, ...PLAYLISTS].map(({ id, title, icon }) => ({ kind: 'Kit.Item', content: title, icon, data: id, ontap: 'playlistTapped' })),
      { owner: this },
    );
    this.onDestroy((this.library as Songs).watch(() => this.draw()));
    this.onDestroy(player.watch(() => this.drawNow()));
    this.onDestroy(() => {
      player.close();
      (this.library as Songs).close();
    });
    this.draw();
  },

  /** Only the page that is shown is drawn: with thousands of songs that is work enough. */
  draw() {
    if (this.destroyed) return;
    const library = this.library as Songs;
    const list = library.items;
    const none = !list.length && library.state === 'ready';
    const tab = this.searching ? -1 : (this.tab as number);
    for (const [at, page] of PAGES.entries()) this.$[`${page}Page`].setShowing(!none && at === tab);
    this.$.empty.setShowing(none);
    this.$.progress.setShowing(library.state === 'looking');
    this.$.progress.set('value', list.length);
    this.$.progress.set('max', list.length + library.waiting || 1);
    this.$.header.set('search', !this.searching);
    this.$.header.set('action', this.searching ? 'back' : '');
    this.$.header.setContent(this.searching ? 'Search' : 'Music');
    this.$.words.setShowing(!!this.searching);
    this.$.tabs.setShowing(!this.searching && !none);
    if (this.searching) this.drawFound();
    else {
      this.$.foundPage.setShowing(false);
      this.$.nothing.setShowing(false);
      if (PAGES[tab] !== 'playlists') this.$[PAGES[tab]!].set('parts', this.parts(PAGES[tab]!, list));
    }
    this.drawNow();
  },
  parts(page: (typeof PAGES)[number], list: Song[]): ShelfPart[] {
    const now = (this.player as Player).song;
    if (page === 'artists') return byLetter(artists(list), ({ name }) => name, artistItem);
    if (page === 'albums') return byLetter(albums(list), ({ title }) => title, albumItem);
    if (page === 'songs') return byLetter(byTitle(list), ({ info }) => info.title, (song) => songItem(song, now));
    // At home the newest albums are first.
    const newest = ({ songs: all }: Album) => Math.max(...all.map(({ date }) => date));
    return [{ id: 'home', title: '', items: albums(list).sort((a, b) => newest(b) - newest(a)).map(albumItem) }];
  },
  drawNow() {
    if (this.destroyed) return;
    const player = this.player as Player;
    const song = player.song ? (this.library as Songs).get(player.song) : undefined;
    this.$.now.setShowing(!!song);
    if (!song) return;
    this.$.now.setContent(song.info.title);
    this.$.now.set('detail', artistOf(song));
    this.$.now.set('picture', song.info.cover ?? null);
    this.$.now.set('icon', song.info.cover ? '' : 'note');
    this.$.toggle.set('icon', player.playing ? 'pause' : 'play');
    this.$.toggle.set('label', player.playing ? 'Pause' : 'Play');
    // The one that plays is marked in the list.
    if (this.marked !== player.song) {
      this.marked = player.song;
      this.draw();
    }
  },
  tabChosen(_sender, { value }) {
    this.tab = value as number;
    this.draw();
    return true;
  },

  // ---- Searching ----
  searchTapped() {
    this.searching = true;
    this.draw();
    setTimeout(() => document.querySelector<HTMLInputElement>('input[type=search]')?.focus());
    return true;
  },
  searchClosed() {
    this.searching = false;
    this.wanted = '';
    this.$.words.set('value', '');
    this.draw();
    return true;
  },
  wordsChanged() {
    this.wanted = String(this.$.words.get('value') ?? '').trim();
    this.drawFound();
    return true;
  },
  drawFound() {
    const words = this.wanted as string;
    const list = words ? (this.library as Songs).items : [];
    const parts = [
      { id: 'artists', title: 'Artists', items: artists(list).filter(({ name }) => contains(words, name)).map((one) => ({ ...artistItem(one), id: `artist ${one.name}` })) },
      { id: 'albums', title: 'Albums', items: albums(list).filter(({ title }) => contains(words, title)).map((one) => ({ ...albumItem(one), id: `album ${one.key}` })) },
      { id: 'songs', title: 'Songs', items: byTitle(list).filter((song) => contains(words, song.info.title, song.info.artist)).map((song) => ({ ...songItem(song, (this.player as Player).song), id: `song ${song.name}` })) },
    ].filter(({ items }) => items.length);
    this.$.found.set('parts', parts);
    this.$.foundPage.setShowing(!words || parts.length > 0);
    this.$.nothing.setShowing(!!words && !parts.length);
  },
  foundTapped(sender: Component, { value }) {
    const [, what, id] = (value as string).match(/^(\w+) (.*)$/s)!;
    if (what === 'artist') return this.artistTapped(sender, { value: id });
    if (what === 'album') return this.albumTapped(sender, { value: id });
    const found = (this.$.found.get('parts') as ShelfPart[]).find((part) => part.id === 'songs')!;
    this.playThese(found.items.map((item) => item.id.slice(5)), id!);
    return true;
  },

  // ---- Lists over the app, and what plays ----
  list(of: Group) {
    (this.$.stack as Stack).push({ kind: 'Music.List', library: this.library, player: this.player, of, onPlay: 'playAsked' } as never, this);
    return true;
  },
  albumTapped(_sender: Component, { value }) {
    const { key, title } = albums((this.library as Songs).items).find((album: Album) => album.key === value)!;
    return this.list({ what: 'album', key, title });
  },
  artistTapped(_sender: Component, { value }) {
    const { name } = artists((this.library as Songs).items).find((artist: Artist) => artist.name === value)!;
    return this.list({ what: 'artist', key: name, title: name });
  },
  playlistTapped(sender: Component) {
    const id = dataOf<Playlist | 'shuffle'>(sender);
    if (id !== 'shuffle') return this.list({ what: 'playlist', key: id, title: PLAYLISTS.find((one) => one.id === id)!.title });
    this.playThese(playlist('added', (this.library as Songs).items).map(({ name }) => name), null, true);
    return true;
  },
  songTapped(_sender: Component, { value }) {
    this.playThese(byTitle((this.library as Songs).items).map(({ name }) => name), value as string);
    return true;
  },
  playAsked(_sender: Component, { value }: Record<string, unknown>) {
    const { names, first, shuffle } = value as { names: string[]; first: string | null; shuffle?: boolean };
    this.playThese(names, first, shuffle);
    return true;
  },
  playThese(names: string[], first: string | null, shuffle?: boolean) {
    if (!names.length) return;
    void (this.player as Player).play(names, first, shuffle);
    this.showNow();
  },
  showNow() {
    (this.$.stack as Stack).push({ kind: 'Music.Now', library: this.library, player: this.player } as never, this);
  },
  nowTapped() {
    this.showNow();
    return true;
  },
  toggleTapped() {
    (this.player as Player).toggle();
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
