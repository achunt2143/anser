import { dataOf } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { forget, knownNetworks, securityText, STATES, stateOf, wifi, type WifiNetwork } from '#kit/wifi.js';
import '#kit/views/Join.js';
import spec from './Known.view.json';
import type { CodeBehind } from './Known.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    this.$.mac.setDetail(wifi()?.macAddress || 'Unknown');
    void this.show();
  },
  async show() {
    const known = await knownNetworks().catch(() => []);
    if (this.destroyed) return;
    this.$.none.setShowing(!known.length);
    this.$.rows.destroyComponents();
    for (const network of known) {
      const detail = stateOf(network) === 'connected' ? STATES['connected'] : securityText(network);
      this.$.rows.createComponent({ kind: 'Kit.Item', content: network.ssid, detail, data: network, ontap: 'networkTapped' }, { owner: this as unknown as Component });
    }
  },
  networkTapped(sender: Component) {
    this.chosen = dataOf<WifiNetwork>(sender);
    this.$.ask.setContent((this.chosen as WifiNetwork).ssid);
    this.$.ask.setOpen(true);
    return true;
  },
  forgetConfirmed() {
    this.$.ask.setOpen(false);
    void forget(this.chosen as WifiNetwork).then(() => this.show());
    return true;
  },
  hiddenTapped() {
    (this.$.join as unknown as { ask(network: null): void }).ask(null);
    return true;
  },
  joinDone(_sender: unknown, event: Record<string, unknown>) {
    if (!event['value']) this.$.toast.say('Connection failed');
    void this.show();
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
