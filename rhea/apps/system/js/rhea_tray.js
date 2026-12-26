/* global SettingsListener */
'use strict';

/**
 * Rhea's additions to the utility tray: today's date as its title, and a
 * slider for the screen's brightness.
 */
(function(exports) {
  const BRIGHTNESS = 'screen.brightness';
  const AUTOMATIC = 'screen.automatic-brightness';

  function RheaTray() {
    this.date = document.getElementById('tray-date');
    this.brightness = document.getElementById('tray-brightness-slider');
  }

  RheaTray.prototype = {
    start: function() {
      this.showDate();
      ['utilitytraywillshow', 'utilitytray-overlayopening',
       'timeformatchange', 'moztimechange'].forEach(
        type => window.addEventListener(type, () => this.showDate()));

      var fill = () => this.brightness.style.setProperty('--value',
        `${(this.brightness.value - this.brightness.min) /
           (this.brightness.max - this.brightness.min) * 100}%`);

      SettingsListener.observe(BRIGHTNESS, 1, value => {
        this.brightness.value = value;
        fill();
      });
      this.brightness.addEventListener('input', () => {
        fill();
        // A level that was picked by hand stays until it is changed again.
        navigator.mozSettings.createLock().set({
          [AUTOMATIC]: false,
          [BRIGHTNESS]: Number(this.brightness.value)
        });
      });
      // The tray would take a drag for its own and start to close.
      ['touchstart', 'touchmove', 'touchend'].forEach(
        type => this.brightness.addEventListener(type,
          evt => evt.stopPropagation()));
    },

    showDate: function() {
      var now = new Date();
      var weekday = now.toLocaleDateString(navigator.language,
        { weekday: 'long' });
      this.date.textContent = `${weekday} ${now.getDate()}`;
    }
  };

  exports.RheaTray = RheaTray;
  window.addEventListener('load', () => new RheaTray().start());
}(window));
