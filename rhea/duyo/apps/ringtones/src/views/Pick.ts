import { onActivity, type Activity } from '#kit';
import { view } from '@duyojs/duyo';

import { player } from '../player.js';
import { blobOf, sections, type Section, type Tone, type ToneKind } from '../tones.js';
import spec from './Pick.view.json';
import type { CodeBehind } from './Pick.view.gen.js';
import { rows } from './Tone.js';

type Asked = Activity<{ type: ToneKind | ToneKind[]; allowNone?: boolean; currentToneID?: string }>;

const KINDS: ToneKind[] = ['ringtone', 'alerttone'];

/** pick.html: gives another app a tone. The kind it asks for comes first, the other one after it. */
export default view(spec, {
  create() {
    this.inherited();
    this.sections = [] as Section[];
    this.player = player(() => this.show());
    onActivity<Asked['source']['data']>((activity) => void this.asked(activity));
  },
  async asked(activity: Asked) {
    this.activity = activity;
    const { type, allowNone, currentToneID } = activity.source.data;
    const wanted = KINDS.filter((kind) => [type].flat().includes(kind));
    this.current = currentToneID ?? '';
    this.sections = await sections([...wanted, ...KINDS.filter((kind) => !wanted.includes(kind))], allowNone);
    this.show();
  },
  show() {
    this.$.list.setItems(rows(this.sections, this.player.playing, this.current));
  },
  chosen(_sender, event) {
    const tone = event['value'] as Tone;
    if (this.player.playing === tone.id) {
      this.player.stop();
      return true;
    }
    this.tone = tone;
    this.current = tone.id;
    this.$.use.setDisabled(false);
    this.show();
    void this.player.play(tone.id, tone.sound).then((good: boolean) => {
      if (good || this.tone !== tone) return;
      this.$.use.setDisabled(true);
      this.$.toast.say('This file cannot be played');
    });
    return true;
  },
  async setTapped() {
    const { name, l10nID, id } = this.tone as Tone;
    this.player.stop();
    (this.activity as Asked).postResult({ name, l10nID, id, blob: await blobOf(this.tone) });
  },
  closed() {
    this.player.stop();
    (this.activity as Asked | undefined)?.postError('cancelled');
    return true;
  },
  destroy() {
    this.player.destroy();
    return this.inherited();
  },
} satisfies CodeBehind & Record<string, unknown>);
