import { stayAwake } from '#kit';
import { kind, view } from '@duyojs/duyo';

import { stopwatch, type Stopwatch } from '../countdown.js';
import { stopwatchText, type Lap } from '../model.js';
import spec from './Stopwatch.view.json';
import type { CodeBehind } from './Stopwatch.view.gen.js';

kind({
  name: 'Clock.LapRow',
  kind: 'rhea.Item',
  classes: 'clock-lap',
  strongValue: true,
  itemChanged() {
    const lap = this['item'] as Lap;
    this['setContent'](`Lap ${lap.id}`);
    this['setValue'](stopwatchText(lap.time));
  },
});

export default view(spec, {
  create() {
    this.inherited();
    this.keep(stopwatch.get());
  },
  keep(state: Stopwatch) {
    this.state = state;
    stopwatch.set(state);
    const runs = state.since !== null;
    this.letSleep?.();
    this.letSleep = runs ? stayAwake('screen') : null;
    const fresh = !runs && state.held === 0;
    this.$.figures.set('text', stopwatchText(state.held));
    this.$.figures.set('since', state.since);
    this.$.go.setContent(runs ? 'Pause' : fresh ? 'Start' : 'Resume');
    this.$.other.setShowing(!fresh);
    this.$.other.setContent(runs ? 'Lap' : 'Reset');
    this.$.laps.setItems(state.laps.map((time, index): Lap => ({ id: index + 1, time })).reverse());
  },
  goTapped() {
    const { since, held, laps } = this.state as Stopwatch;
    this.keep(since === null ? { since: Date.now() - held, held, laps } : { since: null, held: Date.now() - since, laps });
    return true;
  },
  otherTapped() {
    const { since, held, laps } = this.state as Stopwatch;
    if (since === null) {
      this.keep({ since: null, held: 0, laps: [] });
    } else {
      const before = laps.reduce((sum, lap) => sum + lap, 0);
      this.keep({ since, held, laps: [...laps, Date.now() - since - before] });
    }
    return true;
  },
  destroy() {
    this.letSleep?.();
    return this.inherited();
  },
} satisfies CodeBehind & Record<string, unknown>);
