import { pretendBluetooth } from '../../bluetooth/src/pretend.js';
import { pretendPhone, type PretendPhone } from '#kit/pretend.js';

const answered = <T>(value: T | Promise<T>) => Object.assign(Promise.resolve(value), { onsuccess: null, onerror: null });
const failed = (error: object) => Object.assign(Promise.reject(error), { onsuccess: null, onerror: null });
const define = (values: Record<string, unknown>) => {
  for (const [name, value] of Object.entries(values)) Object.defineProperty(navigator, name, { value, configurable: true, writable: true });
};

export const KEYBOARD = 'http://keyboard.localhost/manifest.webapp';
export const HOME = 'http://homescreen.localhost/manifest.webapp';
const network = (ssid: string, security: string[], relSignalStrength: number, known = false) => ({ ssid, bssid: ssid, security, relSignalStrength, known, capabilities: [] });

/** The parts of a phone that Settings has pages for, with a SIM card whose PIN is 1234. */
export class PretendWifi extends EventTarget {
  enabled = true;
  macAddress = '00:11:22:33:44:55';
  networks = [network('Goose Pond', ['WPA-PSK'], 90, true), network('Feather', ['WPA-PSK'], 60), network('Open Lake', [], 30), network('Goose Pond', ['WPA-PSK'], 20, true)];
  known = [this.networks[0]!];
  connection: { status: string; network: object | null } = { status: 'connected', network: this.networks[0]! };
  connectionInformation = { ipAddress: '192.168.0.12', linkSpeed: 144 };
  asked: Array<Record<string, unknown>> = [];
  works = true;
  tell(change: string, more: object = {}) {
    this.dispatchEvent(Object.assign(new Event(change), more));
  }
  getNetworks = () => answered(this.networks);
  getKnownNetworks = () => answered(this.known);
  associate = (wanted: Record<string, unknown>) => {
    this.asked.push(wanted);
    if (!this.works) return failed(new Error('failed'));
    this.connection = { status: 'connected', network: wanted };
    this.tell('statuschange', { status: 'connected', network: wanted });
    return answered(undefined);
  };
  forget = (wanted: { ssid: string }) => {
    this.known = this.known.filter(({ ssid }) => ssid !== wanted.ssid);
    for (const one of this.networks) if (one.ssid === wanted.ssid) one.known = false;
    this.connection = { status: 'disconnected', network: null };
    this.tell('statuschange', { status: 'disconnected' });
    return answered(undefined);
  };
}

export class PretendCard extends EventTarget {
  iccInfo = { iccid: '1', mcc: '310', mnc: '260', msisdn: '5550199' };
  cardState = 'ready';
  pin = '1234';
  locked = false;
  tries = 3;
  getCardLock = () => answered({ enabled: this.locked });
  getCardLockRetryCount = () => answered({ retryCount: this.tries });
  /** The PUK is 12345678, and any other code to open the card with, too. */
  unlockCardLock = ({ lockType, pin, puk, newPin }: { lockType: string; pin?: string; puk?: string; newPin?: string }) => {
    if ((puk ?? pin) !== (lockType === 'pin' ? this.pin : '12345678')) {
      const retryCount = --this.tries;
      if (lockType === 'pin' && !retryCount) [this.tries, this.cardState] = [10, 'pukRequired'];
      return failed(Object.assign(new Error('IncorrectPassword'), { retryCount }));
    }
    if (newPin) this.pin = newPin;
    this.to('ready');
    return answered(undefined);
  };
  to(state: string) {
    this.cardState = state;
    this.dispatchEvent(new Event('cardstatechange'));
  }
  contacts = [{ id: '11', name: ['Greta Greylag'], tel: [{ value: '5550123' }], email: [] }, { id: '12', name: ['Pond'], tel: [{ value: ' ' }, { value: '5550188' }], email: [] }];
  readContacts = () => answered(this.contacts);
  setCardLock = ({ pin, newPin, enabled }: { pin: string; newPin?: string; enabled?: boolean }) => {
    if (pin !== this.pin) return failed(Object.assign(new Error('IncorrectPassword'), { retryCount: --this.tries }));
    this.tries = 3;
    if (newPin) this.pin = newPin;
    else this.locked = !!enabled;
    return answered(undefined);
  };
}

export class PretendConnection extends EventTarget {
  iccId = '1';
  radioState = 'enabled';
  voice = { connected: true, state: 'registered', roaming: false, emergencyCallsOnly: false, network: { longName: 'Goose Mobile', shortName: 'Goose' } };
  data = { connected: false, type: 'lte' };
  networkSelectionMode = 'automatic';
  supportedNetworkTypes = ['gsm', 'wcdma', 'lte'];
  type = 'lte/wcdma/gsm';
  waiting = 1;
  hide = 0;
  diverted: Record<number, string> = { 1: '5550111' };
  barred = new Set<number>();
  barCode = '0000';
  chosen: object | null = null;
  getNetworks = () => answered([{ longName: 'Goose Mobile', shortName: 'Goose', mcc: '1', mnc: '1', state: 'current' }, { longName: 'Swan', shortName: 'Swan', mcc: '1', mnc: '2', state: 'available' }, { longName: 'Fox', shortName: 'Fox', mcc: '1', mnc: '3', state: 'forbidden' }]);
  selectNetwork = (one: object) => ((this.chosen = one), (this.networkSelectionMode = 'manual'), answered(undefined));
  selectNetworkAutomatically = () => ((this.networkSelectionMode = 'automatic'), answered(undefined));
  getPreferredNetworkType = () => answered(this.type);
  setPreferredNetworkType = (type: string) => ((this.type = type), answered(undefined));
  getCallWaitingOption = () => answered(this.waiting);
  setCallWaitingOption = (on: boolean) => ((this.waiting = Number(on)), answered(undefined));
  getCallingLineIdRestriction = () => answered({ n: this.hide, m: 4 });
  setCallingLineIdRestriction = (mode: number) => ((this.hide = mode), answered(undefined));
  getCallForwardingOption = (reason: number) => answered([{ active: !!this.diverted[reason], number: this.diverted[reason] ?? null, serviceClass: 1 }]);
  setCallForwardingOption = ({ reason, number = '' }: { reason: number; number?: string }) => ((this.diverted[reason] = number), answered(undefined));
  getCallBarringOption = ({ program }: { program: number }) => answered({ enabled: this.barred.has(program) });
  setCallBarringOption = ({ program, enabled, password }: { program: number; enabled: boolean; password: string }) => {
    if (password !== this.barCode) return failed(new Error('IncorrectPassword'));
    this.barred[enabled ? 'add' : 'delete'](program);
    return answered(undefined);
  };
  changeCallBarringPassword = ({ pin, newPin }: { pin: string; newPin: string }) => (pin === this.barCode ? ((this.barCode = newPin), answered(undefined)) : failed(new Error('IncorrectPassword')));
}

export class PretendReader extends EventTarget {
  fingers = [{ id: 'f1', number: 1 }];
  adding: number | null = null;
  learn?: { yes(): void; no(error: Error): void };
  #change(more: Partial<PretendReader>) {
    Object.assign(this, more);
    this.dispatchEvent(new Event('change'));
  }
  add = () => {
    this.#change({ adding: 0 });
    return new Promise<void>((yes, no) => void (this.learn = { yes, no }));
  };
  touch(part: number) {
    if (part < 1) return this.#change({ adding: part });
    this.#change({ adding: null, fingers: [...this.fingers, { id: `f${this.fingers.length + 1}`, number: this.fingers.length + 1 }] });
    this.learn!.yes();
  }
  stop = () => {
    this.#change({ adding: null });
    this.learn?.no(new Error('AbortError'));
    return Promise.resolve();
  };
  remove = (id: string) => (this.#change({ fingers: this.fingers.filter((finger) => finger.id !== id) }), Promise.resolve());
}

export class PretendDownload extends EventTarget {
  startTime = new Date();
  contentType = 'image/png';
  constructor(
    public id: string,
    public url: string,
    public state: string,
    public currentBytes: number,
    public totalBytes: number,
    public storagePath = `downloads/${url.split('/').pop()}`,
  ) {
    super();
  }
  #to = (state: string) => {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
    return Promise.resolve(this);
  };
  pause = () => this.#to('stopped');
  resume = () => this.#to('downloading');
}

export function pretendSettings(more: Record<string, unknown> = {}) {
  pretendBluetooth('settings');
  const set: PretendPhone = pretendPhone({
    'lockscreen.enabled': true, 'developer.menu.enabled': true, 'wifi.enabled': true, 'screen.brightness': 0.7, 'screen.timeout': '120', 'audio.volume.content': 9, 'audio.volume.notification': 6,
    'homescreen.manifestURL': HOME, 'keyboard.enabled-layouts': { [KEYBOARD]: { en: true, number: true } }, 'deviceinfo.product_model': 'Xperia XA2', 'deviceinfo.software': 'Anser', 'deviceinfo.os': '2.6',
    'search.cache': { defaultEngine: 'ddg', providers: { google: { title: 'Google' }, ddg: { title: 'DuckDuckGo' } } }, 'tethering.wifi.ssid': 'Anser', 'tethering.wifi.security.password': 'feathers1', 'time.timezone': 'America/New_York', ...more,
  });
  const wifi = new PretendWifi();
  const card = new PretendCard();
  const line = new PretendConnection();
  const reader = new PretendReader();
  const input = (name: string, types: string[]) => ({ name, types });
  const app = (manifestURL: string, manifest: object) => ({ manifestURL, manifest, launch: () => void set.activities.push({ name: 'launch', data: manifestURL }) });
  const all = [new PretendDownload('1', 'https://example.org/goose.png', 'succeeded', 48_000, 48_000), new PretendDownload('2', 'https://example.org/pond.zip', 'downloading', 1_000_000, 4_000_000)];
  define({
    mozWifiManager: wifi,
    mozMobileConnections: [line],
    mozIccManager: Object.assign(new EventTarget(), { getIccById: () => card }),
    mozNfc: {},
    rheaFinger: reader,
    mozVoicemail: { getNumber: () => '999' },
    mozTime: { set: (when: Date) => void set.activities.push({ name: 'time', data: when }) },
    getBattery: () => Promise.resolve(Object.assign(new EventTarget(), { level: 0.8, charging: true, chargingTime: 5400, dischargingTime: Infinity })),
    mozApps: {
      ...(navigator as unknown as { mozApps: object }).mozApps,
      mgmt: {
        getAll: () => answered([
          app(KEYBOARD, { name: 'Built-in Keyboard', role: 'input', inputs: { en: input('English', ['text']), de: input('Deutsch', ['text']), number: input('Number', ['number']) } }),
          app(HOME, { name: 'Default Home Screen', role: 'homescreen' }),
        ]),
      },
    },
    mozDownloadManager: Object.assign(new EventTarget(), {
      getDownloads: () => Promise.resolve([...all]),
      remove: (one: PretendDownload) => Promise.resolve(void all.splice(all.indexOf(one), 1)),
      clearAllDone: () => Promise.resolve(void all.splice(0, all.length, ...all.filter(({ state }) => state !== 'succeeded'))),
    }),
  });
  Object.assign((navigator as unknown as { mozMobileMessage: object }).mozMobileMessage, { getSmscAddress: () => answered({ address: '+15550000' }) });
  Object.assign(window, { __rheaCompat: { device: (part: string) => (part === 'sensors' ? ['light'] : undefined) }, pretendPhone: set });
  return { phone: set, wifi, card, line, reader, downloads: all };
}
