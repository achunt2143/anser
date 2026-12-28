import { view } from '@duyojs/duyo';

import { hour12, onTimeChange, phone, settings } from '../phone.js';
import spec from './Clock.view.json';
import type { CodeBehind } from './Clock.view.gen.js';

const two = (n: number) => String(n).padStart(2, '0');
const moveClock = (when: Date) => phone<{ mozTime: { set(when: Date): void } }>().mozTime.set(when);

/** The phone's date and time, to change them. `fixed`: they come from the network. */
export default view(spec, {
  create() {
    this.inherited();
    const show = () => this.showNow();
    this.ticking = setInterval(show, 1000);
    this.onDestroy(() => clearInterval(this.ticking));
    this.onDestroy(onTimeChange(show));
    this.onDestroy(settings.watch<unknown>('time.timezone', null, show));
    this.onDestroy(settings.watch<unknown>('locale.hour12', null, show));
    this.fixedChanged();
  },
  fixedChanged() {
    this.$.date.setDisabled(this.fixed);
    this.$.time.setDisabled(this.fixed);
  },
  showNow() {
    const now = new Date();
    const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
    const time = `${two(now.getHours())}:${two(now.getMinutes())}`;
    if (this.$.date.value !== date) this.$.date.setValue(date);
    if (this.$.time.value !== time) this.$.time.setValue(time);
    this.$.time.setHour12(hour12());
  },
  dateChosen() {
    const [year, month, day] = String(this.$.date.value).split('-').map(Number);
    const now = new Date();
    now.setFullYear(year!, month! - 1, day!);
    moveClock(now);
    return true;
  },
  timeChosen() {
    const [hours, minutes] = String(this.$.time.value).split(':').map(Number);
    const now = new Date();
    now.setHours(hours!, minutes!, 0);
    moveClock(now);
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
