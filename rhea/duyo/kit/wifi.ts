import { answer, phone, type Request } from './phone.js';

export interface WifiNetwork {
  ssid: string;
  bssid?: string;
  security: string[];
  capabilities?: string[];
  known: boolean;
  hidden?: boolean;
  relSignalStrength: number;
  psk?: string;
  wep?: string;
  password?: string;
  identity?: string;
  eap?: string;
  keyManagement?: string;
}

interface Wifi extends EventTarget {
  enabled: boolean;
  macAddress: string;
  connection: { status: string; network: WifiNetwork | null };
  connectionInformation: { ipAddress?: string; linkSpeed?: number; relSignalStrength?: number } | null;
  getNetworks(soon?: boolean): Request<WifiNetwork[]>;
  getKnownNetworks(): Request<WifiNetwork[]>;
  associate(network: WifiNetwork): Request<void>;
  forget(network: WifiNetwork): Request<void>;
}

export const wifi = (): Wifi | null => phone<{ mozWifiManager?: Wifi }>().mozWifiManager ?? null;

/** The same network from two boxes is one network. */
export const keyOf = ({ ssid, security }: WifiNetwork): string => `${ssid}+${security.join('+')}`;

export type Lock = '' | 'WEP' | 'WPA-PSK' | 'WPA-EAP';
export const lockOf = ({ security: [first = ''] }: WifiNetwork): Lock => (/WEP$/.test(first) ? 'WEP' : /(PSK|SAE)$/.test(first) ? 'WPA-PSK' : /EAP$/.test(first) ? 'WPA-EAP' : '');

export const securityText = (network: WifiNetwork): string => (network.security.length ? `Secured by ${network.security.join(', ')}` : 'Open');

export const STATES: Record<string, string> = {
  authenticating: 'Authenticating…',
  connecting: 'Connecting…',
  associated: 'Obtaining an IP address…',
  connected: 'Connected',
  connectingfailed: 'Connection failed',
  disconnected: 'Not connected',
};

const STRENGTHS = ['Very weak', 'Weak', 'Average', 'Good', 'Very good'];
export const strengthText = (network: WifiNetwork): string => STRENGTHS[Math.min(4, Math.floor(network.relSignalStrength / 20))]!;

/** What the network is doing now, if it is the one in use. */
export const stateOf = (network: WifiNetwork): string => {
  const { network: now, status } = wifi()!.connection;
  return now && keyOf(now) === keyOf(network) ? status : 'disconnected';
};

/** Whether this can be a password of such a network. */
export function isPassword(lock: Lock, password: string, identity = ''): boolean {
  if (lock === 'WPA-PSK') return password.length >= 8;
  if (lock === 'WPA-EAP') return !!password && !!identity;
  if (lock === 'WEP') return [5, 13, 16, 29].includes(password.length) || ([10, 26, 32, 58].includes(password.length) && /^[\da-f]+$/i.test(password));
  return true;
}

export interface Secret {
  password?: string;
  identity?: string;
  eap?: string;
}

export function join(network: WifiNetwork, { password = '', identity = '', eap = 'PEAP' }: Secret = {}): Promise<void> {
  const lock = lockOf(network);
  const wanted = { ...network, security: network.security, ...(lock && { keyManagement: lock }) };
  if (password) {
    if (lock === 'WPA-PSK') wanted.psk = password;
    else if (lock === 'WEP') wanted.wep = password;
    else Object.assign(wanted, { password, identity, eap });
  }
  return answer(wifi()!.associate(wanted));
}

export const forget = (network: WifiNetwork): Promise<void> => answer(wifi()!.forget(network));
export const knownNetworks = async (): Promise<WifiNetwork[]> => [...(await answer(wifi()!.getKnownNetworks()))].sort((a, b) => a.ssid.localeCompare(b.ssid));

/** The networks around, the strongest first and each of them once. `soon`: what the phone still knows from its last look. */
export async function around(soon = false): Promise<WifiNetwork[]> {
  const best = new Map<string, WifiNetwork>();
  for (const network of await answer(wifi()!.getNetworks(soon))) {
    const other = best.get(keyOf(network));
    if (network.ssid && (!other || other.relSignalStrength < network.relSignalStrength)) best.set(keyOf(network), network);
  }
  return [...best.values()].sort((a, b) => b.relSignalStrength - a.relSignalStrength);
}

export function followWifi(changed: (event?: Event & { status?: string; network?: WifiNetwork }) => void): () => void {
  const changes = ['enabled', 'disabled', 'statuschange', 'connectioninfoupdate'];
  for (const change of changes) wifi()?.addEventListener(change, changed);
  changed();
  return () => changes.forEach((change) => wifi()?.removeEventListener(change, changed));
}
