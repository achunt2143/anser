import { pretendWhereNeeded } from '#kit/pretend.js';

import type { Tuner } from './radio.js';

/** A tuner that hears a station at every full megahertz. */
export class PretendTuner extends EventTarget {
  enabled = false;
  frequency: number | null = null;
  frequencyLowerBound = 87.5;
  frequencyUpperBound = 108;
  channelWidth = 0.1;
  antennaAvailable = true;
  enable(frequency: number) {
    this.enabled = true;
    this.dispatchEvent(new Event('enabled'));
    return this.setFrequency(frequency);
  }
  disable() {
    const was = this.enabled;
    this.enabled = false;
    this.frequency = null;
    if (was) this.dispatchEvent(new Event('disabled'));
    return Promise.resolve();
  }
  setFrequency(frequency: number) {
    this.frequency = frequency;
    this.dispatchEvent(new Event('frequencychange'));
    return Promise.resolve();
  }
  seekUp = () => this.setFrequency(Math.floor(this.frequency!) + 1);
  seekDown = () => this.setFrequency(Math.ceil(this.frequency!) - 1);
  cancelSeek = () => Promise.resolve();
  plug(there: boolean) {
    this.antennaAvailable = there;
    this.dispatchEvent(new Event('antennaavailablechange'));
  }
}

export class PretendSpeaker extends EventTarget {
  speakerforced = false;
  set forcespeaker(on: boolean) {
    this.speakerforced = on;
    this.dispatchEvent(new Event('speakerforcedchange'));
  }
}

export function pretendRadio(): PretendTuner {
  pretendWhereNeeded();
  const tuner = new PretendTuner();
  if (!('mozFMRadio' in navigator)) Object.assign(window, { MozSpeakerManager: PretendSpeaker });
  Object.defineProperty(navigator, 'mozFMRadio', { value: tuner as unknown as Tuner, configurable: true });
  return tuner;
}
