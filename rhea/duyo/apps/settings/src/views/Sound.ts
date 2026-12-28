import { activity, playSound, settings } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import spec from './Sound.view.json';
import type { CodeBehind } from './Sound.view.gen.js';

/** The volumes, and the tone each is tried with. Media is tried with the tone for alerts. */
const VOLUMES = { content: 'media.ringtone', notification: 'dialer.ringtone', alarm: 'alarm.ringtone' } as const;
type Channel = keyof typeof VOLUMES;
/** How long the tone goes on after the last change. */
const TRIED_MS = 800;

interface Tone {
  name?: string;
  l10nID?: string;
  id?: string;
  blob?: Blob | null;
}

/** Tones that come with the phone were kept by the name of their translation: `ringer_firefox2`. */
const nameOf = (name: string | { l10nID?: string } | null): string => {
  if (typeof name === 'string') return name;
  const words = (name?.l10nID ?? '').replace(/^(ringer|notifier|ac)_/, '').replace(/2$/, '').replace(/_/g, ' ');
  return !words ? '' : words === 'none' ? 'None' : words[0]!.toUpperCase() + words.slice(1);
};

export default view(spec, {
  create() {
    this.inherited();
    for (const channel of Object.keys(VOLUMES) as Channel[]) {
      const now = (volume: number) => this.trying !== channel && this.$[channel].setValue(Number(volume));
      this.onDestroy(settings.watch(`audio.volume.${channel}`, 8, now));
    }
    for (const [row, tone] of [['ringtone', 'dialer'], ['alert', 'notification']] as const) {
      this.onDestroy(settings.watch<string | { l10nID?: string } | null>(`${tone}.ringtone.name`, null, (name) => this.$[row].setDetail(nameOf(name) || 'Default')));
    }
    this.onDestroy(() => this.quiet());
  },
  volumeMoved(sender: Component) {
    const channel = sender.name as Channel;
    const volume = Number(sender.get('value'));
    if (this.trying !== channel) this.quiet();
    this.trying = channel;
    void settings.set({ [`audio.volume.${channel}`]: volume });
    if (!this.stop) void this.play(channel);
    clearTimeout(this.ending);
    this.ending = setTimeout(() => this.quiet(), TRIED_MS);
    return true;
  },
  async play(channel: Channel) {
    let silent = false;
    this.stop = () => void (silent = true);
    const tone = (await settings.get<Blob | string | null>(VOLUMES[channel], null)) ?? (await settings.get<Blob | string | null>('dialer.ringtone', null));
    if (!tone || silent) return;
    const url = typeof tone === 'string' ? tone : URL.createObjectURL(tone);
    const end = playSound(url, channel, true);
    this.stop = () => {
      end();
      if (typeof tone !== 'string') URL.revokeObjectURL(url);
    };
  },
  quiet() {
    clearTimeout(this.ending);
    (this.stop as (() => void) | undefined)?.();
    this.stop = undefined;
    this.trying = undefined;
  },
  async pick(type: string, setting: string) {
    const currentToneID = await settings.get<string | null>(`${setting}.id`, null);
    const tone = await activity<Tone>('pick', { type, allowNone: type === 'alerttone', currentToneID, includeLocked: false }).catch(() => null);
    if (!tone || (!tone.blob && type === 'ringtone')) return;
    await settings.set({ [setting]: tone.blob ?? null, [`${setting}.name`]: tone.l10nID ? { l10nID: tone.l10nID } : (tone.name ?? ''), [`${setting}.id`]: tone.id });
  },
  ringtoneTapped() {
    void this.pick('ringtone', 'dialer.ringtone');
    return true;
  },
  alertTapped() {
    void this.pick('alerttone', 'notification.ringtone');
    return true;
  },
  manageTapped() {
    activity('configure', { target: 'ringtone' }).catch((error: { name?: string }) => error?.name === 'NO_PROVIDER' && this.$.toast.say('There is no app for ringtones.'));
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
