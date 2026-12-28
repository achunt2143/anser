import { pretendActivity, pretendWhereNeeded } from '#kit/pretend.js';

const device = (address: string, name: string, cod: number) => Object.assign(new EventTarget(), { address, name, cod });
const answered = <T>(value: T) => Object.assign(Promise.resolve(value), { onsuccess: null, onerror: null });
const event = (name: string, more: object = {}) => Object.assign(new Event(name), more);

/** A phone with a headset, and with a watch and a computer around it. */
export class PretendAdapter extends EventTarget {
  state = 'enabled';
  name = 'Xperia XA2';
  address = '00:11:22:33:44:55';
  discoverable = false;
  discovering = false;
  pairingReqs = new EventTarget();
  sent: Array<[string, Blob]> = [];
  paired = [device('a', 'Feather Buds', 0x240404), device('b', 'Laptop', 0x10c)];
  around = [device('c', 'Watch', 0x704), device('d', '', 0)];
  connected = new Set<string>();
  trouble: Error | null = null;
  #change(more: Partial<PretendAdapter>) {
    Object.assign(this, more);
    this.dispatchEvent(event('attributechanged', { attrs: Object.keys(more) }));
    return Promise.resolve();
  }
  enable = () => this.#change({ state: 'enabled' });
  disable = () => this.#change({ state: 'disabled' });
  setName = (name: string) => this.#change({ name });
  setDiscoverable = (discoverable: boolean) => this.#change({ discoverable });
  stopDiscovery = () => this.#change({ discovering: false });
  async startDiscovery() {
    await this.#change({ discovering: true });
    const search = new EventTarget();
    setTimeout(() => this.around.forEach((one) => search.dispatchEvent(event('devicefound', { device: one }))));
    return search;
  }
  async pair(address: string) {
    if (this.trouble) throw this.trouble;
    this.paired.push(this.around.find((one) => one.address === address)!);
    this.dispatchEvent(event('devicepaired'));
  }
  unpair(address: string) {
    this.paired = this.paired.filter((one) => one.address !== address);
    this.dispatchEvent(event('deviceunpaired', { address }));
    return Promise.resolve();
  }
  getPairedDevices = () => this.paired;
  getConnectedDevices = (service: number) => answered(service === 0x110d ? this.paired.filter(({ address }) => this.connected.has(address)) : []);
  #connect(address: string, status: boolean) {
    if (status) this.connected.add(address);
    else this.connected.delete(address);
    this.dispatchEvent(event('a2dpstatuschanged', { address, status }));
    return answered(undefined);
  }
  connect = ({ address }: { address: string }) => this.#connect(address, true);
  disconnect = ({ address }: { address: string }) => this.#connect(address, false);
  sendFile(address: string, blob: Blob) {
    this.sent.push([address, blob]);
    return Promise.resolve();
  }
  ask(method: string, more: object) {
    this.pairingReqs.dispatchEvent(event(method, more));
  }
}

export function pretendBluetooth(page: string): void {
  const phone = pretendWhereNeeded({ 'bluetooth.enabled': true });
  if (!phone) return;
  Object.assign(navigator, { mozBluetooth: { defaultAdapter: new PretendAdapter() } });
  if (page === 'transfer') phone.send('activity', pretendActivity('share', { blobs: [new Blob(['x'])] }));
  if (page === 'onpair') Object.assign(window, { opener: { asking: { method: location.hash.slice(1) || 'confirmation', name: 'Feather Buds', handle: { passkey: 4711, accept: async () => {}, reject: async () => {}, setPinCode: async () => {} } } } });
}
