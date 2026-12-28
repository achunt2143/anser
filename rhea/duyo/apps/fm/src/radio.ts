import { answer, phone, type Request } from '#kit';
import { kept } from '#kit/db.js';

/** The phone's tuner (rhea/compat/compat-radio.js). The headphones are its antenna. */
export interface Tuner extends EventTarget {
  readonly enabled: boolean;
  /** MHz; `null` while it is off. */
  readonly frequency: number | null;
  readonly frequencyLowerBound: number;
  readonly frequencyUpperBound: number;
  readonly channelWidth: number;
  antennaAvailable: boolean;
  enable(frequency: number): Request<void>;
  disable(): Request<void>;
  setFrequency(frequency: number): Request<void>;
  seekUp(): Request<void>;
  seekDown(): Request<void>;
  cancelSeek(): Request<void>;
}

export interface Loudspeaker extends EventTarget {
  forcespeaker: boolean;
  readonly speakerforced: boolean;
}

/** `null` on a device without one. */
export const tuner = (): Tuner | null => phone<{ mozFMRadio?: Tuner }>().mozFMRadio ?? null;

export const loudspeaker = (): Loudspeaker | null => {
  const { MozSpeakerManager: Speaker } = window as unknown as { MozSpeakerManager?: new () => Loudspeaker };
  return Speaker ? new Speaker() : null;
};

/** To a tenth, inside of the band. */
export const inBand = (radio: Pick<Tuner, 'frequencyLowerBound' | 'frequencyUpperBound'>, frequency: number): number =>
  Math.min(radio.frequencyUpperBound, Math.max(radio.frequencyLowerBound, Math.round(frequency * 10) / 10));

export async function quietly(request: Request<unknown>): Promise<boolean> {
  try {
    await answer(request);
    return true;
  } catch {
    return false;
  }
}

/** Favourites and the last station, as Gaia's radio kept them. */
type Station = { name: string; frequency: number };

export const stations = {
  favourites: async (): Promise<number[]> =>
    Object.values(await kept.get<Record<string, Station>>('favlist', {}))
      .map(({ frequency }) => frequency)
      .sort((a, b) => a - b),
  saveFavourites: (list: number[]) => kept.set('favlist', Object.fromEntries(list.map((frequency) => [frequency, { name: String(frequency), frequency }]))),
  last: async (): Promise<number | null> => (await kept.get<Station[]>('historylist', [])).at(-1)?.frequency ?? null,
  saveLast: (frequency: number) => kept.set('historylist', [{ name: String(frequency), frequency }]),
};
