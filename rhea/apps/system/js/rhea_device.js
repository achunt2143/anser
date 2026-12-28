/* global ChromeUtils, Cc, Ci, Services, SettingsListener */
'use strict';

/**
 * The device itself, when Rhea is the shell of a display server.
 *
 * There the server, Evo from Pyxis, has the buttons, the screen and the
 * fingers, and a program of its own may be in front. So Rhea asks for them:
 *
 * - The buttons (power, volume, Home) come to Rhea whatever is in front.
 * - A darker screen, or a dark one, is dark all over, not only where Rhea is.
 * - Somebody who uses another program is somebody who is there: the screen
 *   stays on.
 * - The volume of what plays is the volume of the whole device, as the other
 *   programs do not know Rhea's.
 *
 * Only when Rhea is started as the shell (RHEA_IS_SHELL=1).
 */
window.addEventListener('load', function() {
  if (Services.env.get('RHEA_IS_SHELL') !== '1') {
    return;
  }

  const { PyxisEcho } = ChromeUtils.importESModule(
    'resource://gre/actors/PyxisBridgeParent.sys.mjs'
  );
  const evo = (method, params) => PyxisEcho.call('evo', method, params);
  const complain = e => console.warn('rhea_device:', e.message || e);

  // ---- Buttons --------------------------------------------------------------

  const BUTTONS = {
    'power': 'sleep-button',
    'home': 'home-button',
    'volume-up': 'volume-up-button',
    'volume-down': 'volume-down-button'
  };
  // A held key may come again and again. A second press would end a long one.
  const held = new Set();

  function button({ key, pressed }) {
    const name = BUTTONS[key];
    if (!name || pressed === held.has(key)) {
      return;
    }
    held[pressed ? 'add' : 'delete'](key);
    window.dispatchEvent(new CustomEvent('softwareButtonEvent', {
      detail: { type: `${name}-${pressed ? 'press' : 'release'}` }
    }));
  }

  // ---- Somebody is there -----------------------------------------------------

  // What the screen's timeout goes by. By itself it knows only of Rhea's window.
  const idle = Cc['@mozilla.org/widget/useridleservice;1']
    .getService(Ci.nsIUserIdleServiceInternal);

  PyxisEcho.listen((service, event, body) => {
    if (service !== 'evo') {
      return;
    }
    if (event === 'DeviceKey' && body) {
      button(body);
    } else if (event === 'UserActive') {
      idle.resetIdleTimeOut(0);
    }
  });

  // ---- The veil ---------------------------------------------------------------

  let hasVeil = false;
  // compat-system.js would draw it over Rhea alone.
  window.addEventListener('rhea-veil', event => {
    if (hasVeil) {
      event.preventDefault();
      evo('SetDim', { level: event.detail.level }).catch(complain);
    }
  });

  /** Evo may start later than Rhea, or again. */
  async function offer() {
    try {
      await evo('SetDeviceKeys', { enabled: true });
      await evo('SetDim', { level: 0 });
    } catch (e) {
      setTimeout(offer, 2000);
      return;
    }
    hasVeil = true;
    // Draws it again, there.
    const power = navigator.mozPower;
    power.screenBrightness = power.screenBrightness;
  }
  offer();

  // ---- The volume --------------------------------------------------------------

  const LOUDEST = 15;
  SettingsListener.observe('audio.volume.content', 8, volume => {
    const level = Math.round(Math.min(Math.max(volume, 0), LOUDEST) /
      LOUDEST * 100);
    // Without a sound service there is nothing to set.
    PyxisEcho.call('audio', 'setVolume', { volume: level }).catch(complain);
  });
});
