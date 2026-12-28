import { devices, pairTrouble, type Device } from '#kit/bluetooth.js';
import { kind, view } from '@duyojs/duyo';

import spec from './Devices.view.json';
import type { CodeBehind } from './Devices.view.gen.js';

kind({
  name: 'Bluetooth.Device',
  kind: 'rhea.Item',
  itemChanged() {
    const device = this['item'] as Device;
    this.setContent(device.name);
    this.set('detail', device.status);
    this.set('icon', device.icon);
  },
});

/** The paired devices and those around. A tap on a new one pairs it; what happens then is up to who shows the list. */
export default view(spec, {
  create() {
    this.inherited();
    this.pairing = '';
    this.devices = devices(() => this.show());
    this.show();
    void this.devices.search();
  },
  show() {
    if (this.destroyed || !this.devices) return;
    const paired = this.devices.paired();
    this.$.pairedTitle.setShowing(paired.length > 0);
    this.$.paired.setItems(paired);
    this.$.around.setItems(this.devices.around().map((device: Device) => ({ ...device, status: device.status || this.action })));
    this.$.searching.setShowing(this.devices.searching);
    this.$.search.setShowing(!this.devices.searching);
  },
  searchTapped() {
    void this.devices.search();
    return true;
  },
  pairedTapped(sender) {
    if (!this.pairing) this.doPicked({ value: sender.get('item'), paired: true });
    return true;
  },
  async aroundTapped(sender) {
    if (this.pairing) return;
    const device = sender.get('item') as Device;
    this.pairing = device.id;
    try {
      await this.devices.pair(device.id);
      this.pairing = '';
      this.doPicked({ value: { ...device, paired: true }, paired: false });
    } catch (error) {
      this.pairing = '';
      this.$.trouble.setContent(pairTrouble(error));
      this.$.trouble.setOpen(true);
    }
  },
  destroy() {
    this.devices.stop();
    return this.inherited();
  },
} satisfies CodeBehind & Record<string, unknown>);
