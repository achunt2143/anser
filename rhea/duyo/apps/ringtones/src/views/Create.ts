import { view } from '@duyojs/duyo';

import { player } from '../player.js';
import { create, use } from '../tones.js';
import spec from './Create.view.json';
import type { CodeBehind } from './Create.view.gen.js';

export interface Song {
  blob: Blob;
  name?: string;
  metadata?: { title?: string; artist?: string; picture?: Blob } | null;
}

/** Makes a ringtone of a song. */
export default view(spec, {
  create() {
    this.inherited();
    this.player = player((playing) => {
      this.$.play.setIcon(playing ? 'pause' : 'play');
      this.$.play.setLabel(playing ? 'Pause' : 'Play');
    });
    this.songChanged();
  },
  songChanged() {
    const song = this.song as Song | null;
    this.player?.stop();
    this.$.save.setDisabled(!song);
    this.$.trouble.setOpen(false);
    if (!song) return;
    this.$.title.setContent(this.nameOf());
    this.$.artist.setContent(song.metadata?.artist ?? '');
    this.$.cover.setSrc(song.metadata?.picture ?? null);
    this.$.standard.setValue(false);
  },
  nameOf(): string {
    const { name, metadata } = this.song as Song;
    return metadata?.title || name?.split('/').pop() || 'Untitled';
  },
  async playTapped() {
    if (this.player.playing) return this.player.stop();
    if (!(await this.player.play('song', (this.song as Song).blob))) this.fail('Corrupted File', 'The file is corrupted. It cannot be used to create a ringtone.');
  },
  fail(title: string, message: string) {
    this.$.trouble.setTitle(title);
    this.$.trouble.setContent(message);
    this.$.trouble.setOpen(true);
  },
  async saveTapped() {
    const { blob, metadata } = this.song as Song;
    const standard = this.$.standard.value;
    this.$.save.setDisabled(true);
    this.player.stop();
    try {
      const tone = await create(this.nameOf(), metadata?.artist ?? '', blob);
      if (standard) await use('ringtone', tone);
      this.doCreated({ value: { tone, standard } });
    } catch (error) {
      console.error(error);
      this.fail('Ringtone Not Created', 'There was an issue creating the ringtone. Please try again.');
    }
  },
  closeTapped() {
    this.player.stop();
    this.doClosed({});
    return true;
  },
  destroy() {
    this.player.destroy();
    return this.inherited();
  },
} satisfies CodeBehind & Record<string, unknown>);
