import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import { inBand, loudspeaker, quietly, stations, tuner, type Loudspeaker, type Tuner } from '../radio.js';
import './Station.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';

const WARNINGS = {
  tuner: ['No radio here', 'This device has no FM tuner.'],
  airplane: ['Airplane mode is on', 'Turn off Airplane mode to use FM Radio.'],
  antenna: ['Plug in a headset', 'FM Radio requires a plugged in headset to receive radio signals.'],
} as const;

export default view(spec, {
  create() {
    this.inherited();
    this.tuner = tuner();
    this.at = 87.5;
    this.favourites = [] as number[];
    this.airplane = false;
    /** The radio is to play as soon as the headset is there. */
    this.wanted = true;
    this.seeking = false;
    this.speaker = loudspeaker();
    (this.speaker as Loudspeaker | null)?.addEventListener('speakerforcedchange', () => this.showSpeaker());

    const radio = this.tuner as Tuner | null;
    if (radio) {
      this.$.scale.set('lower', radio.frequencyLowerBound);
      this.$.scale.set('upper', radio.frequencyUpperBound);
      this.at = radio.frequencyLowerBound;
      for (const name of ['enabled', 'disabled']) radio.addEventListener(name, () => this.showPower(false));
      radio.addEventListener('frequencychange', () => this.tuned());
      radio.addEventListener('antennaavailablechange', () => this.antennaChanged());
      window.addEventListener('pagehide', () => void radio.disable());
    }
    this.show();
    this.warn();
    this.showSpeaker();
    this.stopWatching = settings.watch('airplaneMode.status', 'disabled', (status) => {
      this.airplane = status === 'enabled';
      this.warn();
    });
    void this.load();
  },

  async load() {
    this.favourites = await stations.favourites();
    const radio = this.tuner as Tuner | null;
    const last = await stations.last();
    if (radio && last !== null) this.at = inBand(radio, last);
    this.show();
    if (radio?.antennaAvailable) void this.play();
  },

  // ---- What is seen

  /** Why there is no radio, if there is none. */
  warn() {
    const radio = this.tuner as Tuner | null;
    const why = !radio ? 'tuner' : this.airplane ? 'airplane' : radio.antennaAvailable ? null : 'antenna';
    if (why) {
      this.$.warning.setContent(WARNINGS[why][0]);
      this.$.warning.setDetail(WARNINGS[why][1]);
    }
    this.$.warning.setShowing(!!why);
    this.$.radio.setShowing(!why);
  },
  show() {
    const list = this.favourites as number[];
    this.$.figures.setContent(this.at.toFixed(1));
    this.$.scale.set('value', this.at);
    this.$.favourite.setIcon(list.includes(this.at) ? 'star-on' : 'star');
    this.$.favourite.setAttributes({ 'aria-pressed': String(list.includes(this.at)) });
    this.$.stations.setItems(list.map((frequency) => ({ id: frequency, frequency, playing: frequency === this.at })));
  },
  showPower(busy: boolean) {
    const on = !!(this.tuner as Tuner).enabled;
    this.$.power.setIcon(on ? 'stop' : 'play');
    this.$.power.setLabel(on ? 'Off' : 'On');
    this.$.power.setClasses(`fm-power${busy ? ' fm-busy' : ''}`);
  },
  showSpeaker() {
    this.$.speaker.setAttributes({ 'aria-pressed': String(!!(this.speaker as Loudspeaker | null)?.speakerforced) });
  },

  // ---- The tuner

  async play() {
    if (this.airplane) return;
    this.wanted = true;
    this.showPower(true);
    await quietly((this.tuner as Tuner).enable(this.at));
    this.showPower(false);
  },
  async tune(frequency: number) {
    const radio = this.tuner as Tuner;
    this.at = inBand(radio, frequency);
    this.show();
    if (!radio.enabled) return;
    if (this.seeking) await quietly(radio.cancelSeek());
    await quietly(radio.setFrequency(this.at));
  },
  /** It plays another station now, whoever chose it. */
  tuned() {
    const { frequency } = this.tuner as Tuner;
    if (frequency === null) return;
    this.at = inBand(this.tuner as Tuner, frequency);
    void stations.saveLast(this.at);
    this.show();
  },
  async seek(up: boolean) {
    const radio = this.tuner as Tuner;
    if (!radio.enabled) return;
    if (this.seeking) await quietly(radio.cancelSeek());
    this.seeking = true;
    await quietly(up ? radio.seekUp() : radio.seekDown());
    this.seeking = false;
  },
  antennaChanged() {
    const radio = this.tuner as Tuner;
    this.warn();
    if (radio.antennaAvailable) {
      if (this.wanted) void this.play();
    } else {
      this.wanted = radio.enabled;
      void quietly(radio.disable());
    }
  },

  // ---- What the user does

  scaleMoved(_sender, event) {
    this.$.figures.setContent(Number(event['value']).toFixed(1));
    return true;
  },
  scaleLetGo(_sender, event) {
    void this.tune(Number(event['value']));
    return true;
  },
  powerTapped() {
    const radio = this.tuner as Tuner;
    if (radio.enabled) {
      this.wanted = false;
      void quietly(radio.disable());
    } else {
      void this.play();
    }
    return true;
  },
  seekDownTapped() {
    void this.seek(false);
    return true;
  },
  seekUpTapped() {
    void this.seek(true);
    return true;
  },
  speakerTapped() {
    const speaker = this.speaker as Loudspeaker | null;
    if (speaker) speaker.forcespeaker = !speaker.speakerforced;
    return true;
  },
  favouriteTapped() {
    const list = this.favourites as number[];
    this.keepFavourites(list.includes(this.at) ? list.filter((frequency) => frequency !== this.at) : [...list, this.at]);
    return true;
  },
  stationTapped(sender) {
    void this.tune((sender.get('item') as { frequency: number }).frequency).then(() => (this.tuner as Tuner).enabled || this.play());
    return true;
  },
  stationRemoved(_sender, event) {
    this.keepFavourites((this.favourites as number[]).filter((frequency) => frequency !== event['value']));
    return true;
  },
  keepFavourites(list: number[]) {
    this.favourites = list.sort((a, b) => a - b);
    void stations.saveFavourites(this.favourites);
    this.show();
  },

  destroy() {
    this.stopWatching();
    return this.inherited();
  },
} satisfies CodeBehind & Record<string, unknown>);
