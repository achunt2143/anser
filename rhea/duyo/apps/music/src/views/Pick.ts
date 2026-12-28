import { onActivity, type Activity } from '#kit';
import { view } from '@duyojs/duyo';

import { Player } from '../player.js';
import { byLetter, byTitle, contains, songItem, songs, type Songs } from '../songs.js';
import spec from './Pick.view.json';
import type { CodeBehind } from './Pick.view.gen.js';

/** pick.html: gives a song to another app. A tap plays it first. */
export default view(spec, {
  create() {
    this.inherited();
    this.library = songs();
    this.player = new Player(this.library as Songs);
    this.chosen = null as string | null;
    const player = this.player as Player;
    player.onfailed = () => this.$.toast.say('This song cannot be played.');
    onActivity((activity) => (this.activity = activity));
    this.onDestroy((this.library as Songs).watch(() => this.draw()));
    this.onDestroy(() => {
      player.close();
      (this.library as Songs).close();
    });
    this.draw();
  },
  draw() {
    if (this.destroyed) return;
    const { items, state } = this.library as Songs;
    const words = String(this.$.words.get('value') ?? '').trim();
    const list = byTitle(items).filter(({ info }) => !words || contains(words, info.title, info.artist, info.album));
    this.$.songs.set('parts', byLetter(list, ({ info }) => info.title, (song) => songItem(song, this.chosen as string | null)));
    const none = !list.length && state === 'ready';
    this.$.page.setShowing(!none);
    this.$.empty.setShowing(none);
    this.$.done.setDisabled(!this.chosen);
  },
  wordsChanged() {
    this.draw();
    return true;
  },
  songTapped(_sender, { value }) {
    this.chosen = value as string;
    void (this.player as Player).play([value as string], value as string, false);
    this.draw();
    return true;
  },
  closeTapped() {
    (this.player as Player).pause();
    (this.activity as Activity | undefined)?.postError('pick cancelled');
    return true;
  },
  async doneTapped() {
    const { postResult } = this.activity as Activity;
    (this.player as Player).pause();
    this.$.done.setDisabled(true);
    const song = (this.library as Songs).get(this.chosen as string)!;
    const blob = await (this.library as Songs).file(song.name);
    postResult({ type: blob.type, blob, name: song.info.title, metadata: { title: song.info.title, artist: song.info.artist, album: song.info.album, picture: song.info.cover } });
  },
} satisfies CodeBehind & Record<string, unknown>);
