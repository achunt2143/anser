import type { ShelfPart } from '#kit/media/index.js';
import { view } from '@duyojs/duyo';

import type { Player } from '../player.js';
import { albumItem, albums, artistOf, artists, playlist, songItem, type Playlist, type Song, type Songs } from '../songs.js';
import spec from './List.view.json';
import type { CodeBehind } from './List.view.gen.js';

/** Whose songs a page shows. */
export interface Group {
  what: 'album' | 'artist' | 'playlist';
  key: string;
  title: string;
}

/** The songs of an album, of one who sings, or of a list. */
export default view(spec, {
  create() {
    this.inherited();
    const { what, title } = this['of'] as Group;
    this.$.header.setContent(title);
    this.$.top.setShowing(what !== 'playlist');
    this.names = [] as string[];
    this.onDestroy((this['library'] as Songs).watch(() => this.draw()));
    let song = (this['player'] as Player).song;
    this.onDestroy(
      (this['player'] as Player).watch(() => {
        if (song === (this['player'] as Player).song) return;
        song = (this['player'] as Player).song;
        this.draw();
      }),
    );
    this.draw();
  },
  draw() {
    if (this.destroyed) return;
    const { what, key } = this['of'] as Group;
    const list = (this['library'] as Songs).items;
    const now = (this['player'] as Player).song;
    let parts: ShelfPart[];
    let some: Song[];
    if (what === 'playlist') {
      some = playlist(key as Playlist, list);
      parts = [{ id: key, title: '', items: some.map((song) => ({ ...songItem(song, now), ...this.why(song, key as Playlist) })) }];
    } else if (what === 'album') {
      const album = albums(list).find((one) => one.key === key);
      some = album?.songs ?? [];
      this.head(album?.artist ?? '', some, album?.cover);
      const several = new Set(some.map(artistOf)).size > 1;
      parts = [{ id: key, title: '', items: some.map((song) => ({ ...songItem(song, now, several ? artistOf(song) : ''), lead: String(song.info.track ?? '–') })) }];
    } else {
      const own = artists(list).find(({ name }) => name === key)?.songs ?? [];
      const theirs = albums(own);
      some = theirs.flatMap((album) => album.songs);
      this.head(theirs.length === 1 ? '1 album' : `${theirs.length} albums`, some, theirs.find(({ cover }) => cover)?.cover);
      parts = theirs.map((album) => ({ id: album.key, title: albumItem(album).title!, items: album.songs.map((song) => songItem(song, now, '')) }));
    }
    this.names = some.map(({ name }) => name);
    this.$.shelf.set('parts', parts);
    this.$.empty.setShowing(!some.length);
  },
  /** What brought it into the list. */
  why({ info }: Song, id: Playlist) {
    if (id === 'rated') return { value: `${info.rated} ★` };
    return id === 'added' ? {} : { value: `${info.played ?? 0}×` };
  },
  head(by: string, { length }: Song[], cover: Blob | undefined) {
    this.$.by.setContent(by);
    this.$.count.setContent(length === 1 ? '1 song' : `${length} songs`);
    this.$.cover.set('src', cover ?? null);
    this.$.cover.setShowing(!!cover);
  },
  songTapped(_sender, { value }) {
    this.doPlay({ value: { names: this.names, first: value } });
    return true;
  },
  playTapped() {
    this.doPlay({ value: { names: this.names, first: (this.names as string[])[0] ?? null, shuffle: false } });
    return true;
  },
  shuffleTapped() {
    this.doPlay({ value: { names: this.names, first: null, shuffle: true } });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
