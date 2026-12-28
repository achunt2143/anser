import { adapter, turnOn, type Device } from '#kit/bluetooth.js';
import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import './Devices.js';
import spec from './Panel.view.json';
import type { CodeBehind } from './Panel.view.gen.js';

/** Others see the phone for two minutes, not longer. */
const VISIBLE = 120_000;

/** The switch, the phone's own name, and its devices. Settings shows this, too. */
export default view(spec, {
  create() {
    this.inherited();
    const mine = adapter();
    const heard = () => this.show();
    mine?.addEventListener('attributechanged', heard);
    this.onDestroy(() => mine?.removeEventListener('attributechanged', heard));
    this.show();
  },
  show() {
    const mine = adapter();
    const on = mine?.state === 'enabled';
    this.$.on.setValue(on || mine?.state === 'enabling');
    this.$.on.setDisabled(!mine || !['enabled', 'disabled'].includes(mine.state));
    this.$.off.setShowing(!on);
    this.$.more.setShowing(on);
    this.$.visible.setValue(!!mine?.discoverable);
    this.$.rename.setDetail(mine?.name ?? '');
    this.$.address.setDetail(mine?.address || 'Not available');
    if (!on) this.$.menu.setOpen(false);
    // The list searches as soon as it is there, which brings us here again.
    if (on === !!this.listed) return;
    this.listed = on;
    if (on) this.$.place.createComponent({ kind: 'Bluetooth.Devices', onPicked: 'picked' }, { owner: this });
    else this.$.place.destroyComponents();
  },
  onChanged() {
    turnOn(this.$.on.value).catch(() => this.show());
    return true;
  },
  visibleChanged() {
    const visible = this.$.visible.value;
    clearTimeout(this.hiding);
    void settings.set({ 'bluetooth.visible': visible });
    void adapter()!.setDiscoverable(visible);
    if (visible) this.hiding = setTimeout(() => void adapter()!.setDiscoverable(false), VISIBLE);
    return true;
  },
  renameTapped() {
    this.$.name.setValue(adapter()!.name);
    this.$.naming.setOpen(true);
    return true;
  },
  async named() {
    this.$.naming.setOpen(false);
    const name = this.$.name.value.trim() || (await settings.get('deviceinfo.product_model', ''));
    if (name && name !== adapter()!.name) await adapter()!.setName(name);
  },
  picked(_sender: unknown, event: Record<string, unknown>) {
    const device = event['value'] as Device;
    this.device = device;
    if (event['paired']) {
      this.$.menu.setTitle(device.name);
      this.$.menu.setOptions([
        ...(device.connects ? [device.connected ? { value: 'disconnect', label: 'Disconnect' } : { value: 'connect', label: 'Connect' }] : []),
        { value: 'unpair', label: 'Unpair', danger: true },
      ]);
      this.$.menu.setOpen(true);
    } else if (device.connects) void this.connect();
    return true;
  },
  list() {
    return this.$.place.children[0]!['devices'] as ReturnType<typeof import('#kit/bluetooth.js').devices>;
  },
  menuChosen(_sender, event) {
    const { id, connected } = this.device as Device;
    if (event['value'] === 'connect') void this.connect();
    else if (event['value'] === 'disconnect') void this.list().disconnect(id);
    else if (connected) this.$.unpair.setOpen(true);
    else void this.list().unpair(id);
    return true;
  },
  unpairConfirmed() {
    this.$.unpair.setOpen(false);
    void this.list().unpair((this.device as Device).id);
    return true;
  },
  async connect() {
    await this.list()
      .connect((this.device as Device).id)
      .catch(() => this.$.trouble.setOpen(true));
  },
} satisfies CodeBehind & Record<string, unknown>);
