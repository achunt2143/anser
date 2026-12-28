import { onTimeChange } from '#kit';
import { view, type Component, type ComponentEvent } from '@duyojs/duyo';

import './AlarmRow.js';
import spec from './Alarms.view.json';
import type { CodeBehind } from './Alarms.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    this.showDate();
    this.stopTime = onTimeChange(() => {
      this.showDate();
      // Rows of their own for the same alarms, so that they are written the other way.
      this.$.list.setItems([]);
      this.$.list.setItems(this.alarms);
    });
  },
  showDate() {
    this.$.date.setContent(new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }));
    // The next one is due just after midnight.
    const midnight = new Date();
    midnight.setHours(24, 0, 1, 0);
    clearTimeout(this.midnight);
    this.midnight = setTimeout(() => !this.destroyed && this.showDate(), midnight.getTime() - Date.now());
  },
  alarmsChanged() {
    this.$.list.setItems(this.alarms);
  },
  faceTapped() {
    this.$.face.set('digital', !this.$.face.get('digital'));
    return true;
  },
  addTapped() {
    this.doNew({});
    return true;
  },
  rowTapped(sender: Component) {
    this.doEdit({ value: sender['item'] });
    return true;
  },
  rowSwitched(_sender: Component, event: ComponentEvent) {
    this.doSwitch({ value: event['value'] });
    return true;
  },
  destroy() {
    clearTimeout(this.midnight);
    this.stopTime();
    return this.inherited();
  },
} satisfies CodeBehind & Record<string, unknown>);
