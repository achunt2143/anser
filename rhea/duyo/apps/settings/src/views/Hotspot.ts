import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import spec from './Hotspot.view.json';
import type { CodeBehind } from './Hotspot.view.gen.js';

const ON = 'tethering.wifi.enabled';
const NAME = 'tethering.wifi.ssid';
const PASSWORD = 'tethering.wifi.security.password';
/** Without the letters and digits that are taken for each other. */
const SIGNS = 'abcdefghijkmnpqrstuvwxyz23456789';
const newPassword = () => [...crypto.getRandomValues(new Uint8Array(12))].map((n) => SIGNS[n % SIGNS.length]).join('');

export default view(spec, {
  create() {
    this.inherited();
    this.name_ = '';
    this.onDestroy(settings.watch(NAME, '', (name) => ((this.name_ = name), this.show())));
    this.onDestroy(settings.watch(ON, false, (on) => (this.$.on.setValue(on), this.show())));
    this.onDestroy(settings.watch(PASSWORD, '', (password) => {
      this.password = password;
      if (!password) void settings.set({ [PASSWORD]: newPassword() });
    }));
  },
  show() {
    this.$.on.setDetail(this.$.on.value ? `Hotspot “${this.name_}” is enabled` : 'Disabled');
  },
  onChanged() {
    void settings.set({ [ON]: this.$.on.value });
    return true;
  },
  setupTapped() {
    this.$.ssid.setValue(this.name_ as string);
    this.$.password.setValue(this.password as string);
    this.$.setup.setOpen(true);
    return true;
  },
  /** Its two fields, once they can be used. */
  async setupConfirmed() {
    const name = this.$.ssid.value.trim();
    const password = this.$.password.value;
    if (!name || password.length < 8) return this.$.hint.addClass('settings-wrong');
    this.$.hint.removeClass('settings-wrong');
    this.$.setup.setOpen(false);
    const wasOn = this.$.on.value;
    await settings.set({ [NAME]: name, [PASSWORD]: password, ...(wasOn && { [ON]: false }) });
    // It takes the new name only when it starts.
    if (wasOn) setTimeout(() => void settings.set({ [ON]: true }), 1000);
  },
  typed() {
    this.$.hint.removeClass('settings-wrong');
  },
} satisfies CodeBehind & Record<string, unknown>);
