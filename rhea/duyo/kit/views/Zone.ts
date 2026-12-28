import { view } from '@duyojs/duyo';

import { settings } from '../phone.js';
import { cityText, zoneId, zones, type Zone } from '../zones.js';
import spec from './Zone.view.json';
import type { CodeBehind } from './Zone.view.gen.js';

/** The time zone: its region, and a city in it. */
export default view(spec, {
  async create() {
    this.inherited();
    const all = (this.zones = await zones());
    if (this.destroyed) return;
    this.$.region.setOptions(Object.keys(all).sort().map((value) => ({ value, label: value === 'Indian' ? 'Indian Ocean' : value })));
    this.onDestroy(settings.watch('time.timezone', Intl.DateTimeFormat().resolvedOptions().timeZone, (zone) => this.zoneIs(zone)));
  },
  zoneIs(zone: string) {
    const all = this.zones as Record<string, Zone[]>;
    const region = Object.keys(all).find((name) => all[name]!.some((one) => zoneId(name, one) === zone));
    if (!region) return;
    this.$.region.setValue(region);
    this.cities(region);
    this.$.city.setValue(zone);
  },
  cities(region: string) {
    const { compare } = new Intl.Collator('en');
    const some = (this.zones as Record<string, Zone[]>)[region]!;
    this.$.city.setOptions(some.map((one) => ({ value: zoneId(region, one), label: cityText(one) })).sort((a, b) => compare(a.label, b.label)));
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
} satisfies CodeBehind & Record<string, unknown>);
