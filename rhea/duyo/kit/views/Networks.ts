import { view, type Component } from '@duyojs/duyo';

import { dataOf } from '../carrying.js';
import { around, followWifi, forget, join, keyOf, lockOf, securityText, STATES, stateOf, strengthText, wifi, type WifiNetwork } from '../wifi.js';
import './Join.js';
import spec from './Networks.view.json';
import type { CodeBehind } from './Networks.view.gen.js';

/** The networks around come and go. */
const EVERY_MS = 20_000;
/** Wi-Fi that does not come on has no networks, either. */
const PATIENCE_MS = 10_000;
type Asking = Component & { ask(network: WifiNetwork | null, hint?: string): void };

/** The networks around, to join one with a tap. Empty while Wi-Fi is off. `joinHidden()` asks for the name of another. */
export default view(spec, {
  create() {
    this.inherited();
    this.networks = [] as WifiNetwork[];
    this.onDestroy(followWifi((event) => this.changed(event)));
    this.looking = setInterval(() => !document.hidden && void this.look(), EVERY_MS);
    this.waiting = setTimeout(() => {
      this.looked = true;
      this.show();
    }, PATIENCE_MS);
    this.onDestroy(() => (clearInterval(this.looking), clearTimeout(this.waiting)));
  },
  changed(event?: Event & { status?: string; network?: WifiNetwork }) {
    const on = !!wifi()?.enabled;
    if (!on) this.networks = [];
    else if (event?.status === 'connectingfailed') this.$.toast.say(`Unable to connect to ${event.network?.ssid ?? 'the network'}. Check its password.`);
    this.show();
    // First what the phone still knows, which is there at once.
    if (on && !this.was) void this.look(true).then(() => this.look());
    this.was = on;
  },
  async look(soon = false) {
    if (!wifi()?.enabled || (this.busy && !soon)) return;
    this.busy = true;
    this.$.search.setDisabled(true);
    try {
      const networks = await around(soon);
      if (this.destroyed || !wifi()?.enabled) return;
      if (networks.length || !soon) this.networks = networks;
    } catch {
      // The next look may work.
    } finally {
      this.busy = false;
      if (!this.destroyed) {
        this.looked = !soon;
        this.$.search.setDisabled(false);
        this.show();
      }
    }
  },
  /** The one in use is first, also where it is not among those found. */
  show() {
    const all = this.networks as WifiNetwork[];
    const now = wifi()?.connection.network;
    const using = now && ['connecting', 'authenticating', 'associated', 'connected'].includes(wifi()!.connection.status) ? (all.find((one) => keyOf(one) === keyOf(now)) ?? now) : null;
    const list = [...(using ? [using] : []), ...all.filter((one) => one !== using)];
    this.$.searching.setShowing(!list.length);
    this.$.searching.setContent(this.looked ? 'No networks found' : 'Searching…');
    const drawn = JSON.stringify(list.map((one) => [keyOf(one), one.known, Math.floor(one.relSignalStrength / 20), stateOf(one)]));
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    this.$.rows.destroyComponents();
    for (const network of list) {
      const state = stateOf(network);
      const detail = state !== 'disconnected' ? (STATES[state] ?? '') : `${network.known ? 'Known. ' : ''}${securityText(network)}`;
      this.$.rows.createComponent({ kind: 'Kit.Item', content: network.ssid, detail, icon: network.security.length ? 'lock' : 'wifi', value: strengthText(network), data: network, ontap: 'networkTapped' }, { owner: this as unknown as Component });
    }
  },
  searchTapped() {
    void this.look();
    return true;
  },
  networkTapped(sender: Component) {
    const network = dataOf<WifiNetwork>(sender);
    this.chosen = network;
    if (stateOf(network) === 'connected') {
      const { ipAddress = '', linkSpeed } = wifi()!.connectionInformation ?? {};
      this.$.state.setTitle([network.ssid, securityText(network), `Signal: ${strengthText(network)}`, ipAddress && `IP address: ${ipAddress}`, linkSpeed ? `Link speed: ${linkSpeed} Mbit/s` : ''].filter(Boolean).join('\n'));
      this.$.state.setOpen(true);
    } else if (network.known || !lockOf(network)) join(network).catch(() => this.$.toast.say('Connection failed'));
    else (this.$.join as unknown as Asking).ask(network);
    return true;
  },
  joinHidden() {
    (this.$.join as unknown as Asking).ask(null);
  },
  forgetChosen() {
    void forget(this.chosen as WifiNetwork).then(() => this.look());
    return true;
  },
  joinDone(_sender: unknown, event: Record<string, unknown>) {
    if (!event['value']) this.$.toast.say('Connection failed');
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
