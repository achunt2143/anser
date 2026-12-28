import { hour12, onTimeChange } from '#kit';
import { view } from '@duyojs/duyo';

import { snooze } from '../alarms.js';
import { timeText, type Due } from '../model.js';
import { channel, ring, type Word } from '../ringing.js';
import spec from './Ring.view.json';
import type { CodeBehind } from './Ring.view.gen.js';

/** The page of onring.html: one alarm at a time. What comes due meanwhile rings after it. */
export default view(spec, {
  create() {
    this.inherited();
    this.waiting = [] as Due[];
    this.line = channel((word: Word) => {
      if (typeof word === 'object') this.add(word.ring);
    });
    this.stopTime = onTimeChange(() => this.show());
    const first = decodeURIComponent(location.hash.slice(1));
    if (first) this.add(JSON.parse(first) as Due);
    // The system lights the screen for a page that is complete, so it says so only then.
    if (document.readyState === 'complete') this.line.say('ready');
    else window.addEventListener('load', () => this.line.say('ready'), { once: true });
    window.addEventListener('pagehide', () => this.destroy(), { once: true });
  },
  add(due: Due) {
    this.waiting.push(due);
    if (this.waiting.length === 1) this.show(true);
  },
  /** Draws the first one, and has it ring. */
  show(sound?: boolean) {
    const due = this.waiting[0] as Due | undefined;
    if (!due) return;
    const alarm = due.type === 'alarm';
    const [figures, half = ''] = alarm ? timeText(due.hour!, due.minute!, hour12()).split(' ') : ['00:00'];
    this.$.figures.setContent(figures!);
    this.$.half.setContent(half);
    this.$.words.setContent(due.label || (alarm ? 'Alarm' : 'Timer'));
    this.$.snooze.setShowing(alarm);
    if (sound) this.silence = ring(due);
  },
  next() {
    this.silence?.();
    this.silence = null;
    this.waiting.shift();
    if (this.waiting.length) return this.show(true);
    this.line.say('closed');
    window.close();
  },
  async snoozeTapped() {
    const { id } = this.waiting[0] as Due;
    this.silence?.();
    await snooze(id!);
    this.line.say('changed');
    this.next();
  },
  stopTapped() {
    this.next();
    return true;
  },
  destroy() {
    this.silence?.();
    this.stopTime();
    this.line.close();
    return this.inherited();
  },
} satisfies CodeBehind & Record<string, unknown>);
