import { activity } from '#kit';
import { view } from '@duyojs/duyo';

import { player } from '../player.js';
import { blobOf, forget, sections, usedAs, type Section, type Tone } from '../tones.js';
import './Create.js';
import type { Song } from './Create.js';
import spec from './Manage.view.json';
import type { CodeBehind } from './Manage.view.gen.js';
import { rows } from './Tone.js';

const NAMES = { ringtone: 'ringtone', alerttone: 'alert' };

/** manage.html, which Settings opens: listen to all tones, make, share and delete them. */
export default view(spec, {
  create() {
    this.inherited();
    this.sections = [] as Section[];
    this.player = player(() => this.show());
    void this.load();
  },
  async load() {
    this.sections = await sections(['ringtone', 'alerttone']);
    if (!this.destroyed) this.show();
  },
  show() {
    this.$.list.setItems(rows(this.sections, this.player.playing));
  },
  closed() {
    this.player.stop();
    window.close();
    return true;
  },
  chosen(_sender, event) {
    const tone = event['value'] as Tone;
    if (this.player.playing === tone.id) this.player.stop();
    else void this.player.play(tone.id, tone.sound).then((good: boolean) => good || this.$.toast.say('This file cannot be played'));
    return true;
  },
  moreTapped(_sender, event) {
    this.player.stop();
    const tone = (this.tone = event['value'] as Tone);
    this.$.menu.setTitle(tone.name);
    this.$.menu.setOptions([
      { value: 'share', label: `Share ${NAMES[tone.kind]}` },
      ...(tone.remove ? [{ value: 'delete', label: `Delete ${NAMES[tone.kind]}` }] : []),
    ]);
    this.$.menu.setOpen(true);
    return true;
  },
  menuChosen(_sender, event) {
    void (event['value'] === 'share' ? this.share() : this.askDelete());
    return true;
  },
  async share() {
    const tone = this.tone as Tone;
    const name = typeof tone.sound === 'string' ? tone.sound.split('/').pop()! : ((tone.sound as File).name ?? `${tone.name}.ogg`);
    // Nobody can take it, or the user went back: nothing to say about either.
    await activity('share', { type: 'audio/*', number: 1, blobs: [await blobOf(tone)], filenames: [name.split('/').pop()], filepaths: [null], metadata: [{ title: tone.name, artist: tone.detail }] }).catch(() => {});
  },
  async askDelete() {
    const tone = this.tone as Tone;
    const [use] = await usedAs(tone);
    this.$.ask.setTitle(`Delete ${NAMES[tone.kind]}`);
    this.$.ask.setContent(use ? `"${tone.name}" is the current default ${NAMES[use]}. Are you sure you want to delete it?` : `Are you sure you want to delete "${tone.name}"?`);
    this.$.ask.setOpen(true);
  },
  async deleteConfirmed() {
    const tone = this.tone as Tone;
    await forget(tone);
    await this.load();
    this.$.toast.say(tone.kind === 'ringtone' ? 'Ringtone deleted.' : 'Alert deleted.');
  },
  async addTapped() {
    this.player.stop();
    const song = await activity<Song>('pick', { type: 'audio/*' }).catch(() => null);
    if (!song) return;
    this.$.form.setSong(song);
    this.$.making.setOpen(true);
  },
  formClosed() {
    this.$.making.setOpen(false);
    return true;
  },
  created(_sender, event) {
    this.$.making.setOpen(false);
    this.$.toast.say((event['value'] as { standard: boolean }).standard ? 'Ringtone set as default.' : 'New ringtone created.');
    void this.load();
    return true;
  },
  destroy() {
    this.player.destroy();
    return this.inherited();
  },
} satisfies CodeBehind & Record<string, unknown>);
