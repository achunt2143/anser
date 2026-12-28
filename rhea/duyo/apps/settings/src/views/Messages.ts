import { answer, phone, settings, type Request } from '#kit';
import { view } from '@duyojs/duyo';

import { cardReady } from '#kit/mobile.js';
import spec from './Messages.view.json';
import type { CodeBehind } from './Messages.view.gen.js';

// Both are kept for each SIM card, and one of them says when it is off.
const NO_BROADCAST = 'ril.cellbroadcast.disabled';
const ALERTS = 'cmas.enabled';

export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(settings.watch<boolean[]>(NO_BROADCAST, [], (off) => {
      this.$.broadcast.setValue(!off[0]);
      this.$.alerts.setDisabled(!cardReady() || !!off[0]);
    }));
    this.onDestroy(settings.watch<boolean[]>(ALERTS, [true], (on) => this.$.alerts.setValue(!!on[0])));
    this.$.broadcast.setDisabled(!cardReady());
    void this.center();
  },
  async center() {
    const { mozMobileMessage: messages } = phone<{ mozMobileMessage?: { getSmscAddress(): Request<{ address?: string }> } }>();
    const center = cardReady() && messages ? (await answer(messages.getSmscAddress()).catch(() => null))?.address : '';
    if (!this.destroyed) this.$.center.setDetail(center || 'Info not available');
  },
  async change(name: string, value: boolean) {
    const all = [...(await settings.get<boolean[]>(name, []))];
    all[0] = value;
    await settings.set({ [name]: all });
  },
  broadcastChanged() {
    void this.change(NO_BROADCAST, !this.$.broadcast.value);
    return true;
  },
  alertsChanged() {
    void this.change(ALERTS, this.$.alerts.value);
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
