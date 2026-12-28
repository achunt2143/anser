/* global Service */
'use strict';

/**
 * Two things that the engine of Firefox OS did for the sounds of a phone:
 *
 * - Music pauses when a call begins, and goes on after it.
 * - The volume buttons take a photo while the camera is in front. An app asks
 *   for them with a connection named "volume-keys" in its manifest.
 */
(function() {
  // ---- Calls and music ----

  let playing = false; // as the music app says itself
  let interrupted = false;
  const command = what => {
    const port = window.IACHandler && window.IACHandler.getPort('mediacomms');
    if (port) {
      port.postMessage({ command: what });
    }
  };

  window.addEventListener('iac-mediacomms', ({ detail: { type, data } }) => {
    if (type !== 'status') {
      return;
    }
    playing = data.playStatus === 'PLAYING';
    if (playing) {
      interrupted = false; // the user wants to hear it, whatever is going on
    }
  });

  const telephony = navigator.mozTelephony;
  if (telephony) {
    telephony.addEventListener('callschanged', () => {
      const calling = telephony.calls.length > 0 ||
        !!(telephony.conferenceGroup && telephony.conferenceGroup.calls.length);
      if (calling && playing) {
        command('pause');
        interrupted = true;
      } else if (!calling && interrupted) {
        interrupted = false;
        if (!playing) {
          command('playpause');
        }
      }
    });
  }

  // ---- The volume buttons, for the app in front ----

  const ports = new WeakMap(); // window of an app -> its port

  /** The app in front, if the volume buttons are its own. */
  const owner = () => {
    const app = Service.query('getTopMostWindow');
    const ui = Service.query('getTopMostUI');
    return !Service.query('locked') && app && app.manifest &&
      app.manifest.connections && app.manifest.connections['volume-keys'] &&
      ui && ui.name === app.getBottomMostWindow().HIERARCHY_MANAGER &&
      !(telephony && telephony.calls.length) ? app : null;
  };

  const tell = app => {
    if (!ports.has(app)) {
      ports.set(app, new Promise((resolve, reject) => {
        navigator.mozApps.getSelf().then(self =>
          self.connect('volume-keys'))
          .then(([port]) => resolve(port), reject);
      }));
    }
    ports.get(app).then(port => port.postMessage({ pressed: true }), e => {
      ports.delete(app);
      console.warn('rhea_sounds:', e.message || e);
    });
  };

  // Before the sound manager, which would change the volume.
  for (const type of ['volumeup', 'volumedown']) {
    window.addEventListener(type, e => {
      const app = owner();
      if (app) {
        e.stopImmediatePropagation();
        tell(app);
      }
    }, true);
  }
})();
