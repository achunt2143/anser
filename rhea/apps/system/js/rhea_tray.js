/* global SettingsListener */
'use strict';

/**
 * Rhea's additions to the utility tray: the time and the date in large
 * letters, a bar for the screen's brightness, and what each of the quick
 * settings is doing, in words.
 */
(function(exports) {
  const BRIGHTNESS = 'screen.brightness';
  const AUTOMATIC = 'screen.automatic-brightness';
  const SWITCHES = ['wifi', 'data', 'bluetooth', 'airplane-mode'];
  const MINUTE = 60 * 1000;

  function RheaTray() {
    this.clock = document.getElementById('tray-clock');
    this.date = document.getElementById('tray-date');
    this.brightness = document.getElementById('tray-brightness-slider');
    this.timeout = null;
  }

  RheaTray.prototype = {
    start: function() {
      this.showTime();
      ['utilitytraywillshow', 'utilitytray-overlayopening',
       'timeformatchange', 'moztimechange', 'localized'].forEach(
        type => window.addEventListener(type, () => this.showTime()));
      window.addEventListener('utilitytrayhide', () => {
        clearTimeout(this.timeout);
      });
      this.startBrightness();
      this.startStates();
    },

    startBrightness: function() {
      var fill = () => this.brightness.style.setProperty('--value',
        (this.brightness.value - this.brightness.min) /
        (this.brightness.max - this.brightness.min));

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

    startStates: function() {
      SWITCHES.forEach(name => {
        var button = document.getElementById('quick-settings-' + name);
        var show = () => this.showState(name, button);
        new MutationObserver(show).observe(button, {
          attributes: true,
          attributeFilter: ['data-enabled', 'data-initializing',
            'data-enabling', 'data-disabling', 'data-network']
        });
        if (name === 'wifi') {
          window.addEventListener('wifi-statuschange', show);
          window.addEventListener('utilitytraywillshow', show);
        }
        show();
      });
    },

    showState: function(name, button) {
      var state = button.parentNode.querySelector('.quick-settings-state');
      var { enabled, initializing, enabling, disabling, network } =
        button.dataset;
      var id = initializing || enabling || disabling ? 'changing' :
        enabled ? 'on' : 'off';
      var text = '';

      if (id === 'on' && name === 'wifi') {
        var manager = navigator.mozWifiManager;
        var connection = manager && manager.connection;
        text = connection && connection.status === 'connected' &&
          connection.network && connection.network.ssid || '';
        id = text ? id : 'not-connected';
      } else if (id === 'on' && name === 'data') {
        // It carries the text "undefined" while there is no connection.
        text = network && network !== 'undefined' ? network : '';
      }

      if (text) {
        state.removeAttribute('data-l10n-id');
        state.textContent = text;
      } else {
        state.setAttribute('data-l10n-id', 'quick-settings-state-' + id);
      }
    },

    showTime: function() {
      clearTimeout(this.timeout);
      var now = new Date();
      this.clock.textContent = new Intl.DateTimeFormat(navigator.languages, {
        hour: 'numeric', minute: '2-digit', hour12: navigator.mozHour12
      }).formatToParts(now).filter(part => part.type !== 'dayPeriod')
        .map(part => part.value).join('').trim();
      var weekday = now.toLocaleDateString(navigator.language,
        { weekday: 'long' });
      this.date.textContent = `${weekday} ${now.getDate()}`;
      this.timeout = setTimeout(() => this.showTime(),
        MINUTE - now.getTime() % MINUTE + 20);
    }
  };

  exports.RheaTray = RheaTray;
  window.addEventListener('load', () => new RheaTray().start());
}(window));
