/* The phone's fingerprint reader, for the settings and the lock screen:
 * navigator.rheaFinger. Loaded after compat.js, for apps whose manifest asks
 * for "fingerprint". There is none on a computer. */
(function(win) {
  'use strict';

  const { call, device, deviceHooks, eventHooks, fire, define } =
    win.__rheaCompat || {};
  if (!device || !device('finger')) {
    return;
  }
  const finger = (what, args) =>
    call('phone', { op: `finger.${what}`, args: args || {} });

  class FingerReader extends EventTarget {
    constructor() {
      super();
      this._now = device('finger');
    }

    /** What it knows: [{ id, number }]. */
    get fingers() { return this._now.fingers; }
    /** While it learns one: how much of it, from 0 to 1. Otherwise null. */
    get adding() { return this._now.adding; }

    add() { return finger('add'); }
    stop() { return finger('stop'); }
    remove(id) { return finger('remove', { id }); }
    /** Tells with "match" and "miss" when a finger touches the reader. */
    wait(on) { return finger('wait', { on }); }
  }

  const reader = new FingerReader();
  define(navigator, 'rheaFinger', reader);
  deviceHooks.set('finger', now => {
    reader._now = now;
    fire(reader, 'change');
  });
  eventHooks.set('finger', ({ what, left }) => fire(reader, what, { left }));
})(window);
