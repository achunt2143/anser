import { phone } from '../phone.js';

export interface Call extends EventTarget {
  id: { number: string };
  secondId: { number: string } | null;
  state: string;
  serviceId: number;
  disconnectedReason: string | null;
}

export interface Telephony extends EventTarget {
  calls: Call[];
  conferenceGroup: { calls: Call[]; state: string } | null;
  active: unknown;
  dial(number: string, serviceId?: number): Promise<Call | { result: Promise<unknown> }>;
  dialEmergency(number: string): Promise<Call>;
  sendTones(tones: string, pause: number, duration: null, serviceId?: number): Promise<void>;
}

export interface Connection extends EventTarget {
  iccId: string | null;
  radioState: string;
  voice: { connected: boolean; emergencyCallsOnly: boolean; state: string; network: { shortName?: string; longName?: string } | null } | null;
}

export const telephony = (): Telephony | null => phone<{ mozTelephony?: Telephony }>().mozTelephony ?? null;
export const connection = (index = 0): Connection | null => phone<{ mozMobileConnections?: Connection[] }>().mozMobileConnections?.[index] ?? null;

/** Something the user has to know about a call that did not work. */
export class CallTrouble extends Error {
  constructor(
    readonly title: string,
    message: string,
  ) {
    super(message);
  }
}

const UNABLE = new CallTrouble('Unable to call', 'It was not possible to make the call.');
const NO_NETWORK = new CallTrouble('No network', 'Only emergency numbers can be called now.');
const BAD_NUMBER = new CallTrouble('Invalid number', 'The number you have dialed is not valid.');

const TROUBLES: Record<string, CallTrouble | null> = {
  ModifiedDialError: null,
  BadNumberError: BAD_NUMBER,
  DeviceNotAcceptedError: new CallTrouble('No network', 'The network does not accept this phone.'),
  RadioNotAvailable: new CallTrouble('Airplane mode is on', 'Turn airplane mode off to make a call.'),
  BusyError: new CallTrouble('Number is busy', 'The number you are calling is busy.'),
  FDNBlockedError: new CallTrouble('Fixed dialing is on', 'Only the numbers on the SIM card’s list can be called.'),
  FdnCheckFailure: new CallTrouble('Fixed dialing is on', 'Only the numbers on the SIM card’s list can be called.'),
  OtherConnectionInUse: new CallTrouble('Other SIM card in use', 'End the call on the other SIM card first.'),
  OperatorDeterminedBarringError: new CallTrouble('Unable to call', 'The operator does not allow this call.'),
};

/** What to say about an error of the phone; `null` for nothing. */
export const troubleOf = (error: unknown, emergencyOnly = false): CallTrouble | null => {
  const name = typeof error === 'string' ? error : ((error as { name?: string } | null)?.name ?? '');
  return emergencyOnly && name === 'BadNumberError' ? NO_NETWORK : name in TROUBLES ? TROUBLES[name]! : UNABLE;
};

/** Pauses of three seconds, one for each comma, before the tones after it. */
async function sendRest(groups: string[], serviceId: number): Promise<void> {
  let pauses = 1;
  for (const tones of groups) {
    if (!tones) pauses++;
    else {
      await telephony()!.sendTones(tones, 3000 * pauses, null, serviceId);
      pauses = 1;
    }
  }
}

export interface Dialled {
  /** A call began. The phone's call screen is what the user sees next. */
  call?: Call;
  /** It was a code for the network (`*100#`): what it answers. */
  code?: Promise<unknown>;
}

/** Calls a number, which may have tones after commas. `ended` hears of a call that was cut off for a reason. */
export async function call(number: string, ended?: (trouble: CallTrouble) => void): Promise<Dialled> {
  const clean = number.replace(/[\s\-.()]/g, '');
  if (!/^(?!,)[\d#+*,]{1,50}$/.test(clean)) throw BAD_NUMBER;
  const line = connection();
  const mine = telephony();
  if (!mine || !line?.voice) throw NO_NETWORK;
  const emergencyOnly = line.voice.emergencyCallsOnly;
  const [dialled, ...rest] = clean.split(',');
  let made: Call | { result: Promise<unknown> };
  try {
    made = await (emergencyOnly ? mine.dialEmergency(dialled!) : mine.dial(dialled!, 0));
  } catch (error) {
    const trouble = troubleOf(error, emergencyOnly);
    if (trouble) throw trouble;
    return {};
  }
  if ('result' in made) return { code: made.result };
  const one = made;
  if (rest.length) one.addEventListener('connected', () => void sendRest(rest, one.serviceId), { once: true });
  one.addEventListener('disconnected', () => {
    const reason = one.disconnectedReason;
    const trouble = reason && reason !== 'NormalCallClearing' && troubleOf(`${reason}Error`, emergencyOnly);
    if (trouble) ended?.(trouble);
  });
  return { call: one };
}

/** The numbers and codes of the phone itself, `*#06#` and the like: the dialer has to ask before it sends them. */
export const isCode = (number: string): boolean => /^[*#].*#$/.test(number.replace(/\s/g, ''));

