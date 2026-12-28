import { view } from '@duyojs/duyo';

import { isPassword, join, lockOf, type Lock, type WifiNetwork } from '../wifi.js';
import spec from './Join.view.json';
import type { CodeBehind } from './Join.view.gen.js';

/** Asks for what a network wants to know, and joins it. Its `onDone` says how that went. */
export default view(spec, {
  /** Without a network: for a hidden one, whose name nobody hears. */
  ask(network: WifiNetwork | null, hint = '') {
    this.network = network;
    this.$.dialog.setTitle(network ? network.ssid : 'Hidden Network');
    this.$.hint.setContent(hint);
    this.$.hint.setShowing(!!hint);
    this.$.ssid.setShowing(!network);
    this.$.lock.setShowing(!network);
    for (const field of [this.$.ssid, this.$.identity, this.$.password]) field.setValue('');
    this.$.lock.setValue(network ? lockOf(network) : 'WPA-PSK');
    this.$.eap.setValue('PEAP');
    this.lockChosen();
    this.$.dialog.setOpen(true);
  },
  lockChosen() {
    const lock = this.$.lock.value as Lock;
    this.$.eap.setShowing(lock === 'WPA-EAP');
    this.$.identity.setShowing(lock === 'WPA-EAP');
    this.$.password.setShowing(!!lock);
    this.$.shown.setShowing(!!lock);
    return true;
  },
  shownChanged() {
    this.$.password.setType(this.$.shown.checked ? 'text' : 'password');
    return true;
  },
  typed() {
    this.$.hint.setShowing(false);
    return true;
  },
  confirmed() {
    const lock = this.$.lock.value as Lock;
    const ssid = this.$.ssid.value;
    const secret = { password: this.$.password.value, identity: this.$.identity.value.trim(), eap: this.$.eap.value as string };
    const hint = !this.network && !ssid ? 'The network’s name is missing.' : isPassword(lock, secret.password, secret.identity) ? '' : lock === 'WPA-PSK' ? 'The password has at least 8 characters.' : 'This cannot be the password.';
    if (hint) {
      this.$.hint.setContent(hint);
      this.$.hint.setShowing(true);
      return true;
    }
    this.$.dialog.setOpen(false);
    const network = (this.network as WifiNetwork | null) ?? { ssid, security: lock ? [lock] : [], known: false, hidden: true, relSignalStrength: 0 };
    join(network, secret).then(
      () => !this.destroyed && this.doDone({ value: true }),
      () => !this.destroyed && this.doDone({ value: false }),
    );
    return true;
  },
  cancelled() {
    this.$.dialog.setOpen(false);
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
