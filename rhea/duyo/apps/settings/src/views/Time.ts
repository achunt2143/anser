import { hour12, onTimeChange, phone, settings } from '#kit';
import { view } from '@duyojs/duyo';

import spec from './Time.view.json';
import type { CodeBehind } from './Time.view.gen.js';

interface Zone {
  city: string;
  name?: string;
  /** Where it is not region/city. */
  id?: string;
}
type Zones = Record<string, Zone[]>;
const cityText = ({ city, name }: Zone) => name ?? city.split('/').pop()!.replace(/_/g, ' ');
const idOf = (region: string, { id, city }: Zone) => id ?? `${region}/${city}`;
const two = (n: number) => String(n).padStart(2, '0');

export default view(spec, {
  async create() {
    this.inherited();
    const show = () => this.showNow();
    this.ticking = setInterval(show, 1000);
    this.onDestroy(() => clearInterval(this.ticking));
    this.onDestroy(onTimeChange(show));
    this.onDestroy(settings.watch('time.clock.automatic-update.enabled', true, (auto) => this.autoIs(auto)));
    this.onDestroy(settings.watch<boolean | null>('locale.hour12', null, (kept) => {
      this.$.format.setValue(kept === null ? 'auto' : kept ? '12' : '24');
      show();
    }));
    show();
    this.zones = (await import('../../../../../shared/resources/tz.json')).default as Zones;
    if (this.destroyed) return;
    this.$.region.setOptions(Object.keys(this.zones as Zones).sort().map((value) => ({ value, label: value === 'Indian' ? 'Indian Ocean' : value })));
    this.onDestroy(settings.watch('time.timezone', Intl.DateTimeFormat().resolvedOptions().timeZone, (zone) => this.zoneIs(zone)));
  },
  showNow() {
    const now = new Date();
    const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
    const time = `${two(now.getHours())}:${two(now.getMinutes())}`;
    if (this.$.date.value !== date) this.$.date.setValue(date);
    if (this.$.time.value !== time) this.$.time.setValue(time);
    this.$.time.setHour12(hour12());
  },
  autoIs(auto: boolean) {
    this.$.date.setDisabled(auto);
    this.$.time.setDisabled(auto);
    void settings.set({ 'time.timezone.automatic-update.enabled': auto });
  },
  zoneIs(zone: string) {
    const zones = this.zones as Zones;
    const region = Object.keys(zones).find((name) => zones[name]!.some((one) => idOf(name, one) === zone));
    if (!region) return;
    this.$.region.setValue(region);
    this.cities(region);
    this.$.city.setValue(zone);
    this.showNow();
  },
  cities(region: string) {
    const label = new Intl.Collator('en').compare;
    this.$.city.setOptions((this.zones as Zones)[region]!.map((one) => ({ value: idOf(region, one), label: cityText(one) })).sort((a, b) => label(a.label, b.label)));
  },
  moveClock(when: Date) {
    phone<{ mozTime: { set(when: Date): void } }>().mozTime.set(when);
  },
  dateChosen() {
    const [year, month, day] = String(this.$.date.value).split('-').map(Number);
    const now = new Date();
    now.setFullYear(year!, month! - 1, day!);
    this.moveClock(now);
    return true;
  },
  timeChosen() {
    const [hours, minutes] = String(this.$.time.value).split(':').map(Number);
    const now = new Date();
    now.setHours(hours!, minutes!, 0);
    this.moveClock(now);
    return true;
  },
  regionChosen() {
    this.cities(this.$.region.value as string);
    this.$.city.setValue((this.$.city.options as Array<{ value: string }>)[0]!.value);
    return this.cityChosen();
  },
  cityChosen() {
    void settings.set({ 'time.timezone': this.$.city.value, 'time.timezone.user-selected': this.$.city.value });
    return true;
  },
  formatChosen() {
    const format = this.$.format.value;
    void settings.set({ 'locale.hour12': format === 'auto' ? null : format === '12' });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
