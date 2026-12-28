import { lengthText, share } from '#kit/media/index.js';
import { tagsOf } from '#kit/media/tags.js';
import { view } from '@duyojs/duyo';

import type { Player, Repeat } from '../player.js';
import { artistOf, type Source } from '../songs.js';
import spec from './Now.view.json';
import type { CodeBehind } from './Now.view.gen.js';

const NEXT: Record<Repeat, Repeat> = { off: 'all', all: 'song', song: 'off' };
const SAID: Record<Repeat, string> = { off: 'Repeat: off', all: 'Repeat: all songs', song: 'Repeat: this song' };

/** What plays now, with its cover in the ring that is the way through it. */
export default view(spec, {
  create() {
    this.inherited();
    for (const part of [this.$.previous, this.$.next]) part.set('player', this['player']);
    // One song of another app has nothing before or behind it, and is not in the library.
    for (const part of [this.$.previous, this.$.next, this.$.tools]) part.setShowing(!this['single']);
    this.$.header.set('action', this['single'] ? 'close' : 'back');
    this.buttonChanged();
    this.shown = '';
    this.onDestroy((this['player'] as Player).watch(() => this.draw()));
    this.draw();
  },
  buttonChanged() {
    if (!this.$.button) return;
    this.$.button.setContent(this['button'] as string);
    this.$.button.setShowing(!!this['button']);
  },
  draw() {
    if (this.destroyed) return;
    const player = this['player'] as Player;
    const song = player.song ? (this['library'] as Source).get(player.song) : undefined;
    if (this.shown !== player.song) {
      this.shown = player.song;
      this.$.title.setContent(song?.info.title ?? '');
      this.$.by.setContent(song ? [song.info.artist || !this['single'] ? artistOf(song) : '', song.info.album].filter(Boolean).join(' – ') : '');
      this.$.disc.set('cover', song?.info.cover ?? null);
      if (song?.info.cover) void this.sharper(song.name);
    }
    this.$.disc.set('at', player.at);
    this.$.disc.set('length', player.length);
    this.$.at.setContent(lengthText(player.at));
    this.$.left.setContent(`-${lengthText(player.length - Math.floor(player.at))}`);
    this.$.toggle.set('icon', player.playing ? 'pause' : 'play');
    this.$.toggle.set('label', player.playing ? 'Pause' : 'Play');
    this.$.repeat.set('icon', player.repeat === 'song' ? 'repeat-one' : 'repeat');
    this.$.repeat.set('label', SAID[player.repeat]);
    this.$.repeat.setAttributes({ 'aria-pressed': String(player.repeat !== 'off') } as never);
    this.$.shuffle.setAttributes({ 'aria-pressed': String(player.shuffle) } as never);
    this.$.stars.set('value', song?.info.rated ?? 0);
  },
  /** The small cover is there at once; the one in the song is as large as it was made. */
  async sharper(name: string) {
    const { picture } = await tagsOf(await (this['library'] as Source).file(name)).catch(() => ({ picture: undefined }));
    if (picture && !this.destroyed && this.shown === name) this.$.disc.set('cover', picture);
  },
  discTurned(_sender, { value }) {
    (this['player'] as Player).seek(value as number);
    return true;
  },
  toggleTapped() {
    (this['player'] as Player).toggle();
    return true;
  },
  repeatTapped() {
    const player = this['player'] as Player;
    player.setRepeat(NEXT[player.repeat]);
    return true;
  },
  shuffleTapped() {
    const player = this['player'] as Player;
    player.setShuffle(!player.shuffle);
    return true;
  },
  rated(_sender, { value }) {
    const { song } = this['player'] as Player;
    if (song) (this['library'] as Source).update(song, { rated: value as number });
    this.$.stars.set('value', value);
    return true;
  },
  async shareTapped() {
    const { song } = this['player'] as Player;
    if (song) await share([await (this['library'] as Source).file(song)], [song]);
  },
  buttonTapped() {
    this.doButton({});
    return true;
  },
  backTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
