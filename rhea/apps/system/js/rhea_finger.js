/* global Service, SettingsListener */
'use strict';

/**
 * Unlocks with a finger on the phone's reader, also while the screen is off.
 * With a passcode it has to be typed once after each start, and again after
 * too many fingers that the reader does not know.
 */
window.addEventListener('load', function() {
  var reader = navigator.rheaFinger;
  if (!reader) {
    return;
  }
  var passcode = true;
  var opened = false; // since the start
  var waiting = false;

  function update() {
    var wait = !!Service.query('locked') && !!reader.fingers.length &&
      (opened || !passcode);
    if (wait !== waiting) {
      waiting = wait;
      reader.wait(wait).catch(e => console.warn('finger: ' + e.message));
    }
  }

  SettingsListener.observe('lockscreen.passcode-lock.enabled', true, on => {
    passcode = !!on;
    update();
  });
  window.addEventListener('lockscreen-appopened', update);
  window.addEventListener('lockscreen-appclosed', () => {
    opened = true;
    update();
  });
  reader.addEventListener('change', update);

  reader.addEventListener('match', () => {
    waiting = false; // it stops by itself
    navigator.vibrate(30);
    // Turning the screen on locks it, so this has to come first.
    var dark = !Service.query('screenEnabled');
    if (dark) {
      Service.request('turnScreenOn');
    }
    if (Service.query('locked')) {
      Service.request('unlock', { forcibly: dark });
    }
  });
  reader.addEventListener('miss', () => navigator.vibrate([50, 80, 50]));
});
