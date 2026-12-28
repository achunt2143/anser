import { quietly } from '#kit/people.js';
import { settings, stayAwake, type Stack } from '#kit';
import { largePhoto } from '#kit/contacts.js';
import type { Call } from '#kit/calls/calling.js';
import { act, followCalls, lines, numberOf, soundNow, waiting, type Line } from '#kit/calls/running.js';
import { busyTone, followKeySettings, keyDown, waitingTone } from '#kit/calls/tones.js';
import { followNames, refreshNames, whose } from '#kit/names.js';
import { view, type Component } from '@duyojs/duyo';

import { isVoicemail } from '../voicemail.js';
import { callerOf, numberText } from './Row.js';
import './Together.js';
import spec from './Calls.view.json';
import type { CodeBehind } from './Calls.view.gen.js';

/** How long "Call ended" stays before the window goes. */
const LAST_LOOK_MS = 2000;

/** `0:42`, `1:02:03` */
export function clockText(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const [h, min, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(String) as [string, string, string];
  return h === '0' ? `${min}:${s.padStart(2, '0')}` : `${h}:${min.padStart(2, '0')}:${s.padStart(2, '0')}`;
}

export const nameOfCall = (call: Call, voicemail: string | null = null): string => callerOf({ number: numberOf(call), emergency: (call as { emergency?: boolean }).emergency ?? false, voicemail: voicemail !== null && voicemail === numberOf(call) });

/** The calls that go on: the window over everything else, from the first ring to "Call ended". */
export default view(spec, {
  create() {
    this.inherited();
    this.since = new Map<Call, number>();
    this.locked = true; // until it is known: the slide does no harm
    this.voicemail = null as string | null;
    this.asked = new Set<string>();
    this.typedKeys = '';
    this.onDestroy(followKeySettings());
    this.onDestroy(settings.watch('lockscreen.locked', false, (locked) => {
      this.locked = locked;
      this.show();
    }));
    this.onDestroy(followNames(() => !this.destroyed && this.show()));
    this.onDestroy(followCalls(() => this.show(), (call) => this.over(call)));
    this.onDestroy(() => {
      for (const letGo of ['awake', 'screen', 'quiet', 'beep']) (this[letGo] as (() => void) | undefined)?.();
      clearTimeout(this.ticking);
      clearTimeout(this.leaving);
    });
    void refreshNames().then(() => !this.destroyed && this.show());
    // Opened for a call that was over before the window was there.
    if (!lines().length) this.leave();
  },

  // ---- What is seen
  show() {
    if (this.destroyed || !this.$.lines) return;
    const all = lines();
    if (!all.length) return;
    clearTimeout(this.leaving);
    this.leaving = undefined;
    this.awake ??= stayAwake('high-priority');
    const second = waiting(all);
    const single = all.length === 1 ? all[0]! : null;
    const ringing = single?.state === 'incoming';
    this.learn(all);

    const shown = all.map((line) => this.words(line, all));
    const drawn = this.$.lines.children;
    if (drawn.length !== shown.length) {
      this.$.lines.destroyComponents();
      this.$.lines.createComponents(shown.map((words) => ({ kind: 'Phone.Line', onChosen: 'lineTapped', ...words })), { owner: this });
    } else shown.forEach((words, index) => Object.entries(words).forEach(([name, value]) => drawn[index]!.set(name, value)));
    this.showPhoto(second ?? all.find(({ state }) => state !== 'held') ?? all[0]!);

    // A screen that is off shows nobody who calls.
    const mustSee = ringing || !!second;
    if (mustSee) this.screen ??= stayAwake('screen');
    else this.screen = void (this.screen as (() => void) | undefined)?.();
    if (second) this.beep ??= waitingTone();
    else this.beep = void (this.beep as (() => void) | undefined)?.();

    if (mustSee) this.typing(false);
    this.$.incoming.setShowing(ringing && !this.locked);
    this.$.slide.setShowing(ringing && !!this.locked);
    this.$.second.setShowing(!!second);
    this.$.bottom.setShowing(!mustSee);
    this.$.tools.setShowing(!mustSee && !this.$.tones.showing);
    const talking = all.some(({ state }) => state === 'connected');
    const held = !!single && single.state === 'held';
    const dialling = all.some(({ state }) => state === 'dialing' || state === 'alerting');
    this.$.keys.set('off', !talking);
    this.$.mute.set('off', !talking && !dialling);
    this.$.add.set('off', dialling);
    this.$.add.setShowing(!!single);
    this.$.merge.setShowing(!single);
    this.$.merge.set('off', dialling);
    this.$.hold.set('off', dialling);
    this.$.hold.set('on', held);
    this.$.hold.set('label', single ? 'Hold' : 'Swap');
    this.$.hold.set('icon', single ? 'pause' : 'log');
    this.sounds();
    for (const panel of this.pages().pages) {
      const together = all.find((line) => line.together);
      if (together) panel.children[0]!.set('calls', together.calls);
      else this.pages().clear();
    }
  },
  /** When each one began to speak. */
  learn(all: Line[]) {
    const since = this.since as Map<Call, number>;
    for (const line of all) {
      const { calls, state } = line;
      for (const call of calls) {
        if (state === 'connected' && !since.has(call)) {
          since.set(call, Date.now());
          this.wait(line);
        }
        const number = numberOf(call);
        const asked = this.asked as Set<string>;
        if (!asked.has(number)) {
          asked.add(number);
          void isVoicemail(number).then((is) => {
            if (!is || this.destroyed) return;
            this.voicemail = number;
            this.show();
          });
        }
      }
    }
  },
  lasts(line: Line): number {
    const starts = line.calls.flatMap((call) => (this.since as Map<Call, number>).get(call) ?? []);
    return starts.length ? Date.now() - Math.min(...starts) : 0;
  },
  timeOf(line: Line): string {
    return line.calls.some((call) => (this.since as Map<Call, number>).has(call)) ? clockText(this.lasts(line)) : '';
  },
  statusOf(line: Line, all: Line[]): string {
    if (line.state === 'incoming') return all.length > 1 ? 'Calls you, too' : 'Incoming call';
    if (line.state === 'held') return 'On hold';
    if (line.state === 'connected') return this.timeOf(line) || '0:00';
    return line.state === 'disconnected' ? 'Call ended' : 'Calling…';
  },
  words(line: Line, all: Line[]) {
    const [call] = line.calls;
    const caller = line.together ? `Conference (${line.calls.length})` : nameOfCall(call!, this.voicemail as string | null);
    return {
      caller,
      detail: line.together ? line.calls.map((one) => nameOfCall(one)).join(', ') : numberText(numberOf(call!)),
      status: this.statusOf(line, all),
      active: line.state !== 'held',
      does: line.together ? 'Show who takes part' : line.state === 'held' && all.length > 1 && !waiting(all) ? 'Go on with' : '',
    };
  },
  showPhoto(line: Line) {
    const contact = line.together ? undefined : whose(numberOf(line.calls[0]!))?.contact;
    if (contact === this.pictured) return;
    this.pictured = contact;
    const photo = contact ? largePhoto(contact) : null;
    if (this.photo) URL.revokeObjectURL(this.photo);
    this.photo = photo ? URL.createObjectURL(photo) : '';
    this.$.photo.set('style', this.photo ? `background-image: url("${this.photo}")` : '');
    this.$.photo.setClasses(photo ? 'calls-photo calls-photo-some' : 'calls-photo');
  },
  /** Until the next second of this call begins. */
  wait(line: Line) {
    clearTimeout(this.ticking);
    this.ticking = setTimeout(() => this.tick(), 1005 - (this.lasts(line) % 1000));
  },
  tick() {
    const all = lines();
    if (!all.length || this.destroyed) return;
    this.wait(all.find(({ state }) => state === 'connected') ?? all[0]!);
    const drawn = this.$.lines.children;
    all.forEach((line, index) => drawn[index]?.set('status', this.statusOf(line, all)));
    this.sounds();
  },
  /** The phone says a moment later that it did what it was told, so a button that was just used is left alone. */
  sounds() {
    if (Date.now() - ((this.touched as number | undefined) ?? 0) < 1000) return;
    const { muted, speaker } = soundNow();
    this.$.mute.set('on', muted);
    this.$.speaker.set('on', speaker);
  },

  // ---- The end
  over(call: Call) {
    if (call.disconnectedReason === 'Busy' || call.disconnectedReason === 'BusyError') busyTone();
    if (lines().length) return;
    const first = this.$.lines.children[0];
    const time = this.timeOf({ id: '', calls: [call], state: 'disconnected', together: false });
    this.typing(false);
    this.pages().clear();
    first?.set('status', time ? `Call ended, ${time}` : 'Call ended');
    for (const part of ['tools', 'bottom', 'incoming', 'slide', 'second'] as const) this.$[part].setShowing(false);
    this.leave();
  },
  leave() {
    clearTimeout(this.leaving);
    this.leaving = setTimeout(() => !lines().length && window.close(), LAST_LOOK_MS);
  },

  // ---- Buttons
  pages(): Stack {
    return this.$.pages as unknown as Stack;
  },
  answerTapped() {
    act.answer();
    return true;
  },
  endTapped() {
    act.end();
    return true;
  },
  holdAnswerTapped() {
    act.answerAndHold();
    return true;
  },
  endAnswerTapped() {
    act.answerAndEnd();
    return true;
  },
  ignoreTapped() {
    act.ignore();
    return true;
  },
  holdTapped() {
    act.swap();
    return true;
  },
  lineTapped(sender: Component) {
    const line = lines()[this.$.lines.children.indexOf(sender)];
    if (line?.together) this.pages().push({ kind: 'Phone.Together', calls: line.calls, onTrouble: 'splitFailed' }, this as unknown as Component);
    else if (line?.state === 'held') act.swap();
    return true;
  },
  mergeTapped() {
    void act.merge().catch(() => !this.destroyed && this.$.toast.say('Unable to merge calls'));
    return true;
  },
  splitFailed() {
    this.$.toast.say('Unable to unmerge calls');
    return true;
  },
  addTapped() {
    quietly('dial', { type: 'webtelephony/number', number: '' });
    return true;
  },
  muteTapped() {
    this.touched = Date.now();
    this.$.mute.set('on', !this.$.mute['on']);
    act.mute(!!this.$.mute['on']);
    return true;
  },
  speakerTapped() {
    this.touched = Date.now();
    this.$.speaker.set('on', !this.$.speaker['on']);
    act.speaker(!!this.$.speaker['on']);
    return true;
  },

  // ---- Tones for the other side
  typing(on: boolean) {
    if (this.$.tones.showing === on) return;
    this.typedKeys = '';
    this.$.typed.setContent('');
    this.$.tones.setShowing(on);
    this.$.tools.setShowing(!on);
    this.$.hide.setShowing(on);
    this.$.lines.setClasses(on ? 'calls-lines calls-lines-small' : 'calls-lines');
  },
  keysTapped() {
    this.typing(true);
    return true;
  },
  hideTapped() {
    this.typing(false);
    return true;
  },
  keyPressed(_sender: Component, event: Record<string, unknown>) {
    const key = String(event['value']);
    this.typedKeys = `${String(this.typedKeys)}${key}`.slice(-24);
    this.$.typed.setContent(String(this.typedKeys));
    this.quiet = keyDown(key, true);
    return true;
  },
  keyReleased() {
    (this.quiet as (() => void) | undefined)?.();
    this.quiet = undefined;
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
