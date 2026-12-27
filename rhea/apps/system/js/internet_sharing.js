'use strict';
/* global ModalDialog */
/* global Service */

(function(exports) {

  // Local reference to mozSettings
  var settings;

  /**
   * Internet Sharing module responsible for checking the availability of
   * internet sharing based on the status of airplane mode.
   * @requires ModalDialog
   * @class InternetSharing
   */
  function InternetSharing() {}

  InternetSharing.prototype = {
    /**
     * Called whenever there is a setting change in wifi tethering.
     * Validates that we can turn internet sharing on, and saves state to
     * @memberof InternetSharing.prototype
     */
    internetSharingSettingsChangeHanlder: function(evt) {
      if (Service.query('AirplaneMode.isActive') && true === evt.settingValue) {
        var title = 'apmActivated';
        var buttonText = 'ok';
        var message ='noHotspotWhenAPMisOnWifiHotspot';

        ModalDialog.alert(title, message, { title: buttonText });
        settings.createLock().set({
          'tethering.wifi.enabled': false
        });
      }
    },

    /**
     * Starts the InternetSharing class.
     * @memberof InternetSharing.prototype
     */
    start: function() {
      settings = window.navigator.mozSettings;
      // listen changes after value is restored.
      settings.addObserver('tethering.wifi.enabled',
        this.internetSharingSettingsChangeHanlder.bind(this));
      this._followPhone(window.__rheaCompat);
    },

    /**
     * Has the phone open its own Wi-Fi network, or close it. After a start of
     * the phone it is always closed.
     */
    _followPhone: function({ call, device, deviceHooks }) {
      const ENABLED = 'tethering.wifi.enabled';
      const GUESTS = 'tethering.wifi.connectedClients';
      const NAME = 'tethering.wifi.ssid';
      const KEY = 'tethering.wifi.security.password';
      const set = values => settings.createLock().set(values);
      if (!device('hotspot')) {
        return;
      }
      let wanted = device('hotspot').on;
      set({ [ENABLED]: wanted, [GUESTS]: device('hotspot').guests });

      settings.addObserver(ENABLED, async ({ settingValue: on }) => {
        if (on === wanted || on && Service.query('AirplaneMode.isActive')) {
          return;
        }
        wanted = on;
        const lock = settings.createLock();
        const name = (await lock.get(NAME))[NAME];
        const key = (await lock.get(KEY))[KEY];
        call('phone', { op: 'hotspot.set', args: { on, name, key } })
          .catch(e => {
            console.warn('hotspot: ' + e.message);
            wanted = device('hotspot').on;
            set({ [ENABLED]: wanted });
          });
      });
      deviceHooks.set('hotspot', ({ on, guests }) => {
        set({ [GUESTS]: guests });
        // It also ends when Wi-Fi is switched off.
        if (!on && wanted) {
          wanted = false;
          set({ [ENABLED]: false });
        }
      });
    }
  };

  exports.InternetSharing = InternetSharing;

}(window));
