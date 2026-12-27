/* Tags with NFC: navigator.mozNfc, as far as the system app and the settings
 * need it. Handing things from phone to phone by touch is not part of it;
 * today's phones no longer do that. Loaded after compat.js. */
(function(win) {
  'use strict';

  const { call, device, deviceHooks, eventHooks, define } = win.__rheaCompat || {};
  if (!device || !device('nfc')) {
    return;
  }
  const nfc = (what, on) => call('phone', { op: `nfc.${what}`, args: { on } });
  let powered = false;
  const KINDS = ['empty', 'well-known', 'media-type', 'absolute-uri',
    'external', 'unknown', 'unchanged'];

  define(navigator, 'mozNfc', Object.defineProperties(new EventTarget(),
    Object.getOwnPropertyDescriptors({
      get enabled() { return device('nfc').on; },
      startPoll: () => (powered ? nfc('poll', true) : nfc('power', true))
        .then(() => { powered = true; }),
      stopPoll: () => nfc('poll', false),
      powerOff: () => {
        powered = false;
        return nfc('power', false);
      },
      checkP2PRegistration: () => Promise.resolve(false),
      notifyUserAcceptedP2P() {},
      notifySendFileStatus() {}
    })));

  // The phone's service has started anew: tell it again.
  deviceHooks.set('nfc', ({ on }) => {
    if (powered && !on) {
      nfc('power', true);
    }
  });

  const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  eventHooks.set('nfc', ({ what, records }) => {
    const found = what === 'found';
    win.__rheaCompat.deliverMessage(
      found ? 'nfc-manager-tech-discovered' : 'nfc-manager-tech-lost',
      found ? {
        peer: null,
        records: records.map(({ tnf, type, id, payload }) => ({
          tnf: KINDS[tnf], type: bytes(type), id: bytes(id),
          payload: bytes(payload)
        }))
      } : {});
  });
})(window);
