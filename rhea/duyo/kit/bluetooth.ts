import { phone, type Request } from './phone.js';

/** `navigator.mozBluetooth` (rhea/compat/compat-bluetooth.js), and the devices of it as one list that is easy to draw. */
interface PhoneDevice extends EventTarget {
  address: string;
  name: string;
  cod: number;
}

export interface PairingHandle {
  passkey?: string | number;
  accept(): Promise<void>;
  reject(): Promise<void>;
  setPinCode(pin: string): Promise<void>;
}

interface Adapter extends EventTarget {
  state: 'enabled' | 'enabling' | 'disabled' | 'disabling';
  name: string;
  address: string;
  discoverable: boolean;
  discovering: boolean;
  pairingReqs: EventTarget | null;
  enable(): Promise<void>;
  disable(): Promise<void>;
  setName(name: string): Promise<void>;
  setDiscoverable(on: boolean): Promise<void>;
  startDiscovery(): Promise<EventTarget>;
  stopDiscovery(): Promise<void>;
  pair(address: string): Promise<void>;
  unpair(address: string): Promise<void>;
  getPairedDevices(): PhoneDevice[];
  getConnectedDevices(service: number): Request<PhoneDevice[]>;
  connect(device: PhoneDevice): Request<void>;
  disconnect(device: PhoneDevice): Request<void>;
  sendFile(address: string, blob: Blob): Promise<void>;
}

export const adapter = (): Adapter | null => phone<{ mozBluetooth?: { defaultAdapter: Adapter | null } }>().mozBluetooth?.defaultAdapter ?? null;

/** What a device says it is (its class): the icon for it. */
export function iconOf(cod: number): string {
  const [major, minor] = [(cod >> 8) & 0x1f, (cod >> 2) & 0x3f];
  return { 1: 'computer', 2: 'phone', 4: 'headphones', 5: minor & 0x10 ? 'keypad' : 'bluetooth', 6: 'image', 7: 'watch' }[major] ?? 'bluetooth';
}

export interface Device {
  id: string;
  name: string;
  icon: string;
  paired: boolean;
  /** Sound or keys: something to stay connected to, not only to send files to. */
  connects: boolean;
  connected: boolean;
  status: string;
}

const PROFILES = { hfp: 0x111e, a2dp: 0x110d, hid: 0x1124 } as const;
type Profile = keyof typeof PROFILES;

const connectedText = (profiles: Set<Profile>): string =>
  !profiles.size ? '' : ['Connected', 'Connected to phone audio', 'Connected to media audio', 'Connected to phone/media audio'][Number(profiles.has('hfp')) + 2 * Number(profiles.has('a2dp'))]!;

/** Why pairing did not work, in words for the user. */
export const pairTrouble = (error: unknown): string =>
  /auth/i.test(String(error)) ? 'Unable to pair with the device. Check that the PIN is correct.' : /repeated/i.test(String(error)) ? 'Unable to pair with the device. Too many requests.' : 'Unable to pair with the device. Check that it is still in range and has Bluetooth turned on.';

/** The paired devices and those around, kept up to date until `stop()`. */
export function devices(changed: () => void) {
  const mine = adapter();
  const found = new Map<string, PhoneDevice>();
  const busy = new Map<string, string>();
  const profiles = new Map<string, Set<Profile>>();
  const stops = new AbortController();
  let search: EventTarget | null = null;

  const profilesOf = (address: string) => profiles.get(address) ?? new Set<Profile>();
  const draw = (device: PhoneDevice, paired: boolean): Device => ({
    id: device.address,
    name: device.name || 'Unknown device',
    icon: iconOf(device.cod),
    paired,
    connects: [4, 5].includes((device.cod >> 8) & 0x1f),
    connected: profilesOf(device.address).size > 0,
    status: busy.get(device.address) ?? connectedText(profilesOf(device.address)),
  });
  const byName = (a: Device, b: Device) => a.name.localeCompare(b.name);
  const phoneDevice = (id: string) => mine?.getPairedDevices().find(({ address }) => address === id) ?? found.get(id);

  const during = async <T>(id: string, status: string, work: Promise<T>): Promise<T> => {
    busy.set(id, status);
    changed();
    try {
      return await work;
    } finally {
      busy.delete(id);
      changed();
    }
  };
  const listen = (event: string, heard: (event: Event) => void) => mine?.addEventListener(event, heard, { signal: stops.signal });
  const watchConnections = async () => {
    for (const [profile, service] of Object.entries(PROFILES) as Array<[Profile, number]>) {
      for (const { address } of await mine!.getConnectedDevices(service)) profiles.set(address, profilesOf(address).add(profile));
      listen(`${profile}statuschanged`, (event) => {
        const { address, status } = event as unknown as { address: string; status: boolean };
        const now = profilesOf(address);
        if (status) now.add(profile);
        else now.delete(profile);
        profiles.set(address, now);
        changed();
      });
    }
    changed();
  };
  if (mine) {
    for (const event of ['attributechanged', 'devicepaired', 'deviceunpaired']) listen(event, changed);
    void watchConnections();
  }

  const list = {
    get on() {
      return mine?.state === 'enabled';
    },
    get searching() {
      return !!mine?.discovering;
    },
    paired: (): Device[] => (mine?.getPairedDevices() ?? []).map((device) => draw(device, true)).sort(byName),
    around(): Device[] {
      const known = new Set(mine?.getPairedDevices().map(({ address }) => address));
      return [...found.values()].filter(({ address }) => !known.has(address)).map((device) => draw(device, false));
    },
    async search() {
      if (!list.on) return;
      found.clear();
      changed();
      search = await mine!.startDiscovery();
      search.addEventListener(
        'devicefound',
        (event) => {
          const { device } = event as unknown as { device: PhoneDevice };
          found.set(device.address, device);
          changed();
        },
        { signal: stops.signal },
      );
    },
    stopSearching: async () => void (mine?.discovering && (await mine.stopDiscovery().catch(() => {}))),
    async pair(id: string) {
      await list.stopSearching();
      await during(id, 'Pairing with device…', mine!.pair(id));
    },
    unpair: (id: string) => mine!.unpair(id),
    connect: (id: string) => during(id, 'Connecting…', Promise.resolve(mine!.connect(phoneDevice(id)!))),
    disconnect: async (id: string) => void (await mine!.disconnect(phoneDevice(id)!)),
    stop() {
      stops.abort();
      void list.stopSearching();
    },
  };
  return list;
}

export const turnOn = (on: boolean): Promise<void> => (on ? adapter()!.enable() : adapter()!.disable());
