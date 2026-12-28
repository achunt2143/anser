import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import { hasLightSensor } from '../device.js';
import spec from './Display.view.json';
import type { CodeBehind } from './Display.view.gen.js';

/** Not at each step of the finger. */
const EVERY_MS = 150;

export default view(spec, {
  create() {
    this.inherited();
    this.$.auto.setShowing(hasLightSensor());
    if (hasLightSensor()) this.onDestroy(settings.watch('screen.automatic-brightness', false, (auto) => this.$.brightness.setShowing(!auto)));
    this.onDestroy(settings.watch('screen.brightness', 0.5, (level) => !this.next && this.$.brightness.setValue(Math.round(Number(level) * 100))));
    this.onDestroy(() => clearTimeout(this.next));
  },
  brightnessMoved() {
    this.next ??= setTimeout(() => {
      this.next = undefined;
      void settings.set({ 'screen.brightness': this.$.brightness.value / 100 });
    }, EVERY_MS);
    return true;
  },
  autoChanged() {
    this.$.brightness.setShowing(!this.$.auto.get('value'));
  },
} satisfies CodeBehind & Record<string, unknown>);
