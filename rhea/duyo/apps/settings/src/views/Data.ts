import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import { cardReady, connection, currentApn, followMobile, operatorName } from '#kit/mobile.js';
import spec from './Data.view.json';
import type { CodeBehind } from './Data.view.gen.js';

const ON = 'ril.data.enabled';
const ROAMING = 'ril.data.roaming_enabled';
/** Whether the costs are still to be spoken of. */
const warns = (name: string) => settings.get(`${name}.warningDialog.enabled`, true);

export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(settings.watch(ON, false, (on) => this.$.on.setValue(on)));
    this.onDestroy(settings.watch(ROAMING, false, (on) => this.$.roaming.setValue(on)));
    this.onDestroy(settings.watch('ril.data.apnSettings', [], () => void currentApn().then((apn) => !this.destroyed && this.$.apn.setDetail(apn?.apn ?? 'Automatic'))));
    this.onDestroy(followMobile(() => {
      const ready = cardReady();
      this.$.operator.setDetail(ready ? operatorName() || 'No network' : connection() ? 'No SIM card' : 'Not available');
      this.$.choose.setDetail(connection()?.networkSelectionMode === 'manual' ? 'Manual' : 'Automatic');
      for (const row of [this.$.on, this.$.roaming, this.$.choose, this.$.apn]) row.setDisabled(!ready);
    }));
  },
  async wanted(name: string, on: boolean, dialog: { setOpen(open: boolean): void }) {
    if (on && (await warns(name))) dialog.setOpen(true);
    else await settings.set({ [name]: on });
  },
  async agreed(name: string, dialog: { setOpen(open: boolean): void }) {
    dialog.setOpen(false);
    await settings.set({ [name]: true, [`${name}.warningDialog.enabled`]: false });
  },
  onChanged() {
    void this.wanted(ON, this.$.on.value, this.$.askOn);
    return true;
  },
  dataConfirmed() {
    void this.agreed(ON, this.$.askOn);
    return true;
  },
  roamingChanged() {
    void this.wanted(ROAMING, this.$.roaming.value, this.$.askRoaming);
    return true;
  },
  roamingConfirmed() {
    void this.agreed(ROAMING, this.$.askRoaming);
    return true;
  },
  /** Back to how it still is. */
  async refused() {
    this.$.askOn.setOpen(false);
    this.$.askRoaming.setOpen(false);
    const [on, roaming] = [await settings.get(ON, false), await settings.get(ROAMING, false)];
    if (this.destroyed) return;
    this.$.on.setValue(on);
    this.$.roaming.setValue(roaming);
  },
  operatorTapped() {
    this.doPage({ page: 'Operator' });
    return true;
  },
  apnTapped() {
    this.doPage({ page: 'Apns' });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
