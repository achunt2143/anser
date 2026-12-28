import { hour12 } from '#kit';
import { view } from '@duyojs/duyo';

import { isOn, repeatText, timeText, type Alarm } from '../model.js';
import spec from './AlarmRow.view.json';
import type { CodeBehind } from './AlarmRow.view.gen.js';

export default view(spec, {
  itemChanged() {
    const alarm = this.item as Alarm;
    this.setContent(timeText(alarm.hour, alarm.minute, hour12()));
    this.setDetail([alarm.label, alarm.days.length ? repeatText(alarm.days) : ''].filter(Boolean).join(' · '));
    this.$.enabled.setValue(isOn(alarm));
    this.$.enabled.setAttributes({ 'aria-label': `Alarm at ${this.content}` });
  },
  switched(_sender, event) {
    this.doSwitch({ value: { alarm: this.item as Alarm, on: event['value'] === true } });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
