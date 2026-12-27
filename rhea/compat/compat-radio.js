/* The old API for the FM radio (navigator.mozFMRadio) and for the loudspeaker
 * (MozSpeakerManager), for apps whose manifest asks for the radio. Loaded after
 * compat.js. The headphones are the radio's antenna. */
(function(win) {
  'use strict';

  const { call, device, deviceHooks, handlers, fire, define } =
    win.__rheaCompat || {};
  if (!device || !device('fm') || navigator.mozFMRadio) {
    return; // the app says that there is no radio
  }

  const phone = (op, args) => new win.DOMRequest(
    call('phone', { op, args: args || {} }));

  class FMRadio extends EventTarget {
    constructor() {
      super();
      this._now = device('fm');
      this.antennaAvailable = !!device('headphones');
    }

    get enabled() { return this._now.on; }
    get frequency() { return this._now.on ? this._now.frequency : null; }
    get frequencyLowerBound() { return this._now.lower; }
    get frequencyUpperBound() { return this._now.upper; }
    get channelWidth() { return this._now.step; }

    enable(frequency) { return phone('fm.enable', { frequency }); }
    disable() { return phone('fm.disable'); }
    setFrequency(frequency) { return phone('fm.tune', { frequency }); }
    seekUp() { return phone('fm.seek', { up: true }); }
    seekDown() { return phone('fm.seek', { up: false }); }
    cancelSeek() { return phone('fm.stop'); }

    _update(now) {
      const before = this._now;
      this._now = now;
      if (before.on !== now.on) {
        fire(this, now.on ? 'enabled' : 'disabled');
      }
      if (now.on && before.frequency !== now.frequency) {
        fire(this, 'frequencychange');
      }
    }

    _antenna(plugged) {
      if (this.antennaAvailable !== plugged) {
        this.antennaAvailable = plugged;
        fire(this, 'antennaavailablechange');
      }
    }
  }
  handlers(FMRadio.prototype, 'enabled', 'disabled', 'frequencychange',
    'antennaavailablechange');

  const radio = new FMRadio();
  define(navigator, 'mozFMRadio', radio);

  const speakers = new Set();
  class SpeakerManager extends EventTarget {
    constructor() {
      super();
      this.speakerforced = !!device('speaker');
      speakers.add(this);
    }
    get forcespeaker() { return this.speakerforced; }
    set forcespeaker(on) {
      call('phone', { op: 'speaker.force', args: { on: !!on } }).catch(e =>
        console.warn('speaker: ' + e.message));
    }
  }
  handlers(SpeakerManager.prototype, 'speakerforcedchange');
  define(win, 'MozSpeakerManager', SpeakerManager);

  // compat.js follows the headphones as well.
  const headphones = deviceHooks.get('headphones');
  deviceHooks.set('headphones', plugged => {
    headphones(plugged);
    radio._antenna(plugged);
  });
  deviceHooks.set('fm', now => radio._update(now));
  deviceHooks.set('speaker', on => speakers.forEach(s => {
    if (s.speakerforced !== on) {
      s.speakerforced = on;
      fire(s, 'speakerforcedchange');
    }
  }));
})(window);
