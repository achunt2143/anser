import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import { followWifi, wifi } from '#kit/wifi.js';
import '#kit/views/Networks.js';
import spec from './Wifi.view.json';
import type { CodeBehind } from './Wifi.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(followWifi(() => {
      const on = !!wifi()?.enabled;
      this.$.on.setDisabled(!wifi());
      this.$.on.setValue(on);
      this.$.off.setShowing(!on);
      this.$.more.setShowing(on);
    }));
  },
  onChanged() {
    void settings.set({ 'wifi.enabled': this.$.on.value });
    return true;
  },
  manageTapped() {
    this.doPage({ page: 'Known' });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
