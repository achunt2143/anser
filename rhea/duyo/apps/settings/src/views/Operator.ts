import { answer, dataOf } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { connection, type Network } from '#kit/mobile.js';
import spec from './Operator.view.json';
import type { CodeBehind } from './Operator.view.gen.js';

/** What the phone calls them, and the three things it can be told. */
const TYPES: Record<string, string> = { any: 'lte/wcdma/gsm', umts: 'wcdma/gsm-auto', gsm: 'gsm' };
const STATES = { available: 'Available', connected: 'Connected', current: 'Connected', forbidden: 'Forbidden', unknown: '' };

export default view(spec, {
  async create() {
    this.inherited();
    const line = connection()!;
    if (!line.supportedNetworkTypes.includes('lte')) this.$.type.setOptions([{ value: 'any', label: 'Automatic' }, { value: 'gsm', label: '2G only' }]);
    this.manual(line.networkSelectionMode === 'manual');
    this.$.auto.setDisabled(false);
    const type = await answer(line.getPreferredNetworkType()).catch(() => null);
    if (this.destroyed || !type) return;
    this.$.type.setValue(Object.keys(TYPES).find((name) => TYPES[name] === type) ?? 'any');
    this.$.type.setDisabled(false);
  },
  manual(on: boolean) {
    this.$.auto.setValue(!on);
    this.$.hint.setShowing(!on);
    this.$.manual.setShowing(on);
    if (on) void this.search();
  },
  async typeChosen() {
    await answer(connection()!.setPreferredNetworkType(TYPES[this.$.type.value as string]!)).catch(() => this.$.toast.say('Network type could not be set'));
  },
  async autoChanged() {
    const auto = this.$.auto.value;
    // By hand is only what somebody has chosen by hand: until then nothing changes.
    if (auto) await answer(connection()!.selectNetworkAutomatically()).catch(() => this.$.toast.say('Connection failed'));
    if (!this.destroyed) this.manual(!auto);
  },
  async search() {
    if (this.busy) return;
    this.busy = true;
    this.$.search.setDisabled(true);
    this.$.searching.setContent('Searching… This can take a minute or two.');
    this.$.searching.setShowing(true);
    this.$.rows.destroyComponents();
    const found = await answer(connection()!.getNetworks()).catch(() => null);
    this.busy = false;
    if (this.destroyed) return;
    this.$.search.setDisabled(false);
    this.$.searching.setShowing(!found?.length);
    this.$.searching.setContent(found ? 'No operators found' : 'The search did not work. Try again.');
    this.show([...(found ?? [])]);
  },
  show(found: Network[]) {
    this.$.rows.destroyComponents();
    for (const network of found) {
      this.$.rows.createComponent(
        { kind: 'Kit.Item', content: network.longName || network.shortName, detail: STATES[network.state] ?? '', disabled: network.state === 'forbidden', data: network, ontap: 'networkTapped' },
        { owner: this as unknown as Component },
      );
    }
  },
  searchTapped() {
    void this.search();
    return true;
  },
  async networkTapped(sender: Component) {
    const network = dataOf<Network>(sender);
    sender.set('detail', 'Connecting…');
    const works = await answer(connection()!.selectNetwork(network)).then(
      () => true,
      () => false,
    );
    if (!sender.destroyed) sender.set('detail', works ? 'Connected' : 'Connection failed');
    if (!works || this.destroyed) return;
    for (const other of this.$.rows.children) if (other !== sender && other.get('detail') === 'Connected') other.set('detail', 'Available');
  },
} satisfies CodeBehind & Record<string, unknown>);
