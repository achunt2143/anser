import { onMessage, stayAwake } from '#kit';
import { view } from '@duyojs/duyo';

import { due, list, remove, turnOff, turnOn } from '../alarms.js';
import { newAlarm, nextRing, untilWords, type Alarm, type Due } from '../model.js';
import { channel, type Word } from '../ringing.js';
import './Alarms.js';
import './Editor.js';
import './Stopwatch.js';
import './Timer.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';

/** The message of the phone's alarm: ours, by its number, or the timer with all it needs. */
type Rang = { data: { type: 'normal' | 'snooze'; id: number } | (Due & { type: 'timer' }) };

export default view(spec, {
  create() {
    this.inherited();
    /** The ringing window, and what waits until it can hear. */
    this.ringing = { window: null as Window | null, opening: false, ready: false, waiting: [] as Due[] };
    this.line = channel((word) => this.heard(word));
    void this.load();
    onMessage<Rang>('alarm', ({ data }) => void this.rang(data));
  },

  async load() {
    const alarms = await list();
    if (!this.destroyed) this.$.alarms.set('alarms', alarms);
  },

  // ---- What the views say the user did

  newAlarm() {
    this.$.editor.edit(newAlarm(new Date()));
    return true;
  },
  editAlarm(_sender, event) {
    this.$.editor.edit(event['value'] as Alarm);
    return true;
  },
  saveAlarm(_sender, event) {
    void this.turnOn(event['value'] as Alarm);
    return true;
  },
  switchAlarm(_sender, event) {
    const { alarm, on } = event['value'] as { alarm: Alarm; on: boolean };
    void (on ? this.turnOn(alarm) : turnOff(alarm).then(() => this.load()));
    return true;
  },
  deleteAlarm(_sender, event) {
    void remove(event['value'] as Alarm).then(() => this.load());
    return true;
  },
  async turnOn(alarm: Alarm) {
    await turnOn(alarm);
    await this.load();
    const now = new Date();
    this.$.toast.say(untilWords(nextRing(alarm, now).getTime() - now.getTime()));
  },
  tabChosen(_sender, event) {
    (['alarms', 'timer', 'stopwatch'] as const).forEach((name, index) => this.$[name].setShowing(index === event['value']));
    this.$.alarms.$.face!.set('running', event['value'] === 0);
    return true;
  },

  // ---- Ringing

  /** The phone woke up. It may sleep again at once, so it is held until the window is there. */
  async rang(data: Rang['data']) {
    this.letSleep?.();
    this.letSleep = stayAwake('cpu', 30_000);
    if (data.type === 'timer') this.$.timer.keep(null);
    const what = data.type === 'timer' ? data : await due(data);
    if (what) this.ring(what);
    await this.load();
  },
  ring(what: Due) {
    const { window: open, opening, ready, waiting } = this.ringing;
    if (opening || (open && !open.closed)) {
      if (!ready) return void waiting.push(what);
      this.line.say({ ring: what });
      this.letSleep?.();
      return;
    }
    // The first one goes along in the address, so that the window can ring whatever becomes of this page.
    // While it opens, the engine already delivers what comes next: another alarm, or that the window is ready.
    const ringing = (this.ringing = { window: null as Window | null, opening: true, ready: false, waiting: [] as Due[] });
    ringing.window = window.open(`/onring.html#${encodeURIComponent(JSON.stringify(what))}`, '_blank', 'attention');
    ringing.opening = false;
  },
  heard(word: Word) {
    if (word === 'ready') {
      this.ringing.ready = true;
      for (const what of this.ringing.waiting.splice(0)) this.line.say({ ring: what });
      this.letSleep?.();
    } else if (word === 'closed') {
      this.ringing.window = null;
    } else if (word === 'changed') {
      void this.load();
    }
  },

  destroy() {
    this.line.close();
    return this.inherited();
  },
} satisfies CodeBehind & Record<string, unknown>);
