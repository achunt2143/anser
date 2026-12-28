import { answer, phone, settings, type Request } from './phone.js';

/** The parts of the SIM card's and the network's interfaces that Settings uses. */
export interface Card extends EventTarget {
  iccInfo: { iccid: string; mcc?: string; mnc?: string; msisdn?: string } | null;
  cardState: string;
  getCardLock(type: 'pin'): Request<{ enabled: boolean }>;
  setCardLock(what: { lockType: 'pin'; pin: string; enabled?: boolean; newPin?: string }): Request<void>;
  /** `type` as in `LOCKS`. */
  getCardLockRetryCount(type: string): Request<{ retryCount: number }>;
  unlockCardLock(what: { lockType: string; pin?: string; puk?: string; newPin?: string }): Request<void>;
  readContacts(type: 'adn'): Request<Array<{ name: string[] | null; tel: Array<{ value: string }> | null }>>;
}

export interface Network {
  longName: string;
  shortName: string;
  mcc: string;
  mnc: string;
  state: 'available' | 'connected' | 'current' | 'forbidden' | 'unknown';
}

export interface Connection extends EventTarget {
  iccId: string | null;
  radioState: string;
  voice: { connected: boolean; state: string; roaming: boolean; network: { longName?: string; shortName?: string; mcc?: string; mnc?: string } | null };
  data: { connected: boolean; type: string | null };
  networkSelectionMode: 'automatic' | 'manual';
  supportedNetworkTypes: string[];
  getNetworks(): Request<Network[]>;
  selectNetwork(network: Network): Request<void>;
  selectNetworkAutomatically(): Request<void>;
  getPreferredNetworkType(): Request<string>;
  setPreferredNetworkType(type: string): Request<void>;
  getCallWaitingOption(): Request<number>;
  setCallWaitingOption(on: boolean): Request<void>;
  getCallingLineIdRestriction(): Request<{ n: number; m: number }>;
  setCallingLineIdRestriction(mode: number): Request<void>;
  getCallForwardingOption(reason: number): Request<Array<{ active: boolean; number: string | null; serviceClass: number }>>;
  setCallForwardingOption(option: { action: number; reason: number; number?: string; serviceClass: number }): Request<void>;
  getCallBarringOption(option: { program: number; serviceClass: number }): Request<{ enabled: boolean }>;
  setCallBarringOption(option: { program: number; enabled: boolean; password: string; serviceClass: number }): Request<void>;
  changeCallBarringPassword(change: { pin: string; newPin: string }): Request<void>;
}

type Mobile = {
  mozMobileConnections?: ArrayLike<Connection>;
  mozIccManager?: EventTarget & { getIccById(id: string): Card | null };
  mozTelephony?: { dial(code: string): Promise<{ result?: Promise<{ statusMessage?: string }> }> };
};

/** Null on a phone without a modem. */
export const connection = (): Connection | null => phone<Mobile>().mozMobileConnections?.[0] ?? null;

export const card = (): Card | null => {
  const id = connection()?.iccId;
  return (id && phone<Mobile>().mozIccManager?.getIccById(id)) || null;
};

/** What a card can ask for before it works, by its state: the kind of code, and its name. */
const LOCKS: Record<string, { type: string; name: string }> = {
  pinRequired: { type: 'pin', name: 'PIN' },
  pukRequired: { type: 'puk', name: 'PUK' },
  networkLocked: { type: 'nck', name: 'NCK' },
  corporateLocked: { type: 'cck', name: 'CCK' },
  serviceProviderLocked: { type: 'spck', name: 'SPCK' },
  network1Locked: { type: 'nck1', name: 'NCK1' },
  network2Locked: { type: 'nck2', name: 'NCK2' },
  hrpdNetworkLocked: { type: 'hnck', name: 'HNCK' },
  ruimCorporateLocked: { type: 'rcck', name: 'RCCK' },
  ruimServiceProviderLocked: { type: 'rspck', name: 'RSPCK' },
};
/** The code the card waits for. */
export const cardLock = (): { type: string; name: string } | null => LOCKS[card()?.cardState ?? ''] ?? null;

/** Calls, messages and data need a card that is not locked. */
export const cardReady = (): boolean => card()?.cardState === 'ready';

export const operatorName = (): string => {
  const network = connection()?.voice.network;
  return network?.longName || network?.shortName || '';
};

/** Tells of every change of the card, the network or the radio, and once at the start. */
export function followMobile(changed: () => void): () => void {
  const line = connection();
  let known: Card | null = null;
  const heard = () => {
    if (card() !== known) {
      known?.removeEventListener('cardstatechange', heard);
      known = card();
      known?.addEventListener('cardstatechange', heard);
    }
    changed();
  };
  const changes = ['iccchange', 'voicechange', 'datachange', 'radiostatechange'];
  for (const change of changes) line?.addEventListener(change, heard);
  heard();
  return () => {
    for (const change of changes) line?.removeEventListener(change, heard);
    known?.removeEventListener('cardstatechange', heard);
  };
}

/** The phone answers this code itself, without the network. */
export async function imei(): Promise<string> {
  try {
    return (await (await phone<Mobile>().mozTelephony!.dial('*#06#')).result)?.statusMessage ?? '';
  } catch {
    return '';
  }
}

// ---- Data: the access point -----------------------------------------------------------------------------------------

export interface Apn {
  carrier?: string;
  apn: string;
  user?: string;
  password?: string;
  types: string[];
}

const APNS = 'ril.data.apnSettings';

/** Those the operator of this card is known for. */
export async function knownApns(): Promise<Apn[]> {
  const { mcc = '', mnc = '' } = card()?.iccInfo ?? {};
  const all = (await import('../../shared/resources/apn.json')).default as unknown as Record<string, Record<string, Array<Omit<Apn, 'types'> & { type?: string[] }>>>;
  return (all[mcc]?.[mnc] ?? []).filter(({ type, apn }) => apn && type?.includes('default')).map(({ type, ...rest }) => ({ ...rest, types: type! }));
}

/** The one somebody chose. */
export const currentApn = async (): Promise<Apn | null> => (await settings.get<Apn[][]>(APNS, []))[0]?.find(({ types }) => types?.includes('default')) ?? null;

/** For data only: what is set for picture messages and the like stays. Without one, the phone takes the one that fits the card. */
export async function useApn(apn: Apn | null): Promise<void> {
  const [mine = [], ...others] = await settings.get<Apn[][]>(APNS, []);
  await settings.set({ [APNS]: [[...(apn ? [{ ...apn, types: ['default'] }] : []), ...mine.filter(({ types }) => !types?.includes('default'))], ...others] });
}

// ---- Calls ----------------------------------------------------------------------------------------------------------

const VOICE = 1;

/** Reasons as the network counts them, in the order Settings shows them. */
export const DIVERTS = [
  { reason: 0, label: 'Always Forward', detail: 'Always use this number' },
  { reason: 1, label: 'Forward When Busy', detail: 'Number when busy' },
  { reason: 2, label: 'Forward When Unanswered', detail: 'Number when unanswered' },
  { reason: 3, label: 'Forward When Unreachable', detail: 'Number when unreachable' },
];

export async function divertedTo(reason: number): Promise<string> {
  const rules = await answer(connection()!.getCallForwardingOption(reason));
  return [...rules].find(({ active, serviceClass }) => active && serviceClass & VOICE)?.number ?? '';
}

/** Without a number the calls stay here. */
export const divert = (reason: number, number: string): Promise<void> =>
  answer(connection()!.setCallForwardingOption({ action: number ? 3 : 4, reason, serviceClass: VOICE, ...(number && { number }) }));

export const BARS = [
  { program: 0, label: 'All', out: true },
  { program: 1, label: 'International', out: true },
  { program: 2, label: 'International Except Home Country', out: true },
  { program: 3, label: 'All', out: false },
  { program: 4, label: 'All While Roaming', out: false },
];

export const isBarred = async (program: number): Promise<boolean> => (await answer(connection()!.getCallBarringOption({ program, serviceClass: VOICE }))).enabled;
export const bar = (program: number, enabled: boolean, password: string): Promise<void> => answer(connection()!.setCallBarringOption({ program, enabled, password, serviceClass: VOICE }));

// ---- The PIN --------------------------------------------------------------------------------------------------------

export interface PinTrouble {
  retryCount?: number;
}

/** What to tell after a wrong PIN. */
export const triesText = ({ retryCount }: PinTrouble): string =>
  retryCount === undefined ? 'The PIN was incorrect.'
  : retryCount === 0 ? 'The SIM card is locked now. It asks for the PUK code when the phone starts.'
  : `The PIN was incorrect. You have ${retryCount === 1 ? 'one try' : `${retryCount} tries`} left before the SIM card is locked.`;
