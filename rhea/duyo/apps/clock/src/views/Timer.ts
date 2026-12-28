import { view } from '@duyojs/duyo';

import { countdown, type Countdown } from '../countdown.js';
import { countdownText, SOUNDS } from '../model.js';
import spec from './Timer.view.json';
import type { CodeBehind } from './Timer.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    this.$.sound.setOptions(SOUNDS);
    this.$.sound.setValue('ac_awake.opus');
    this.show(countdown.get());
  },
  keep(state: Countdown | null) {
    void countdown.set(state);
    this.show(state);
  },
  /** The timer as it is now: running, standing, or none. */
  show(state: Countdown | null) {
    this.state = state;
    this.$.setting.setShowing(!state);
    this.$.running.setShowing(!!state);
    if (state) {
      this.$.figures.set('until', state.until);
      this.$.figures.set('text', countdownText(state.left));
      this.$.pause.setContent(state.until === null ? 'Resume' : 'Pause');
    }
  },
  wheelTurned() {
    this.$.start.setDisabled(this.$.hours.value === 0 && this.$.minutes.value === 0);
    return true;
  },
  startTapped() {
    const left = (this.$.hours.value * 60 + this.$.minutes.value) * 60_000;
    this.keep({ until: Date.now() + left, left, sound: String(this.$.sound.value), vibrate: this.$.vibrate.value });
    return true;
  },
  pauseTapped() {
    const state = this.state as Countdown;
    const { until, left } = state;
    this.keep(until === null ? { ...state, until: Date.now() + left } : { ...state, until: null, left: Math.max(0, until - Date.now()) });
    return true;
  },
  plusTapped() {
    const state = this.state as Countdown;
    const { until, left } = state;
    this.keep({ ...state, until: until === null ? null : until + 60_000, left: left + 60_000 });
    return true;
  },
  cancelTapped() {
    this.keep(null);
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
