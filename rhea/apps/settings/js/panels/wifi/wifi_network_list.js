/* global SpatialNavigationHelper */
define(function(require) {
  'use strict';

  var DialogService = require('modules/dialog_service');
  var WifiUtils = require('modules/wifi_utils');
  var WifiHelper = require('shared/wifi_helper');
  var WifiContext = require('modules/wifi_context');
  var wifiManager = WifiHelper.getWifiManager();

  var WifiNetworkList = function(elements) {
    var list = elements.wifiAvailableNetworks;

    var wifiNetworkList = {
      _scanRate: 5000, // 5s after last scan results
      _scanning: false,
      _autoscan: false,
      _index: {}, // index of all scanned networks
      _networks: {},
      _missed: {}, // how often in a row a network was not found
      _list: elements.wifiAvailableNetworks,
      clear: function(addScanningItem) {
        // clear the network list
        this._index = {};
        this._networks = {};
        this._missed = {};

        // remove all items except the text expl.
        // and the "search again" button
        var wifiItems = list.querySelectorAll('li:not([data-state])');
        var len = wifiItems.length;
        for (var i = len - 1; i >= 0; i--) {
          list.removeChild(wifiItems[i]);
        }

        list.dataset.state = addScanningItem ? 'on' : 'off';
      },
      // Brings the list up to date without emptying it: rows keep their place
      // while someone is reading or about to tap one.
      _merge: function(found) {
        var self = this;
        var rows = this._rows();

        // A network may be missing from one search and back in the next.
        Object.keys(this._index).forEach(function(key) {
          if (found[key]) {
            self._missed[key] = 0;
          } else if (WifiHelper.isConnected(self._networks[key]) ||
                     (self._missed[key] || 0) < 1) {
            self._missed[key] = (self._missed[key] || 0) + 1;
          } else {
            self._index[key].remove();
            delete self._index[key];
            delete self._networks[key];
            delete self._missed[key];
          }
        });

        var isFirst = !Object.keys(this._index).length;
        var keys = Object.keys(found).sort(function(a, b) {
          var barDelta = WifiHelper.getSignalLevel(found[b]) -
                         WifiHelper.getSignalLevel(found[a]);
          // If two networks have the same signal strength,
          // then sort by name.
          return barDelta || a.localeCompare(b);
        });

        keys.forEach(function(key) {
          var network = found[key];
          var look = [network.known, network.connected,
            WifiHelper.getSignalLevel(network),
            WifiHelper.getNetworkStatus(network)].join();
          var old = self._index[key];
          self._networks[key] = network;
          if (old && old.dataset.look === look) {
            return;
          }
          var row = WifiUtils.newListItem({
            network: network,
            // the newest one: it knows whether there is a password
            onClick: function() { self._toggleNetwork(self._networks[key]); },
            showNotInRange: true
          });
          row.dataset.look = look;
          self._index[key] = row;
          if (old) {
            old.replaceWith(row);
          } else {
            list.insertBefore(row, elements.scanItem);
          }
          // put connected network on top of list
          if (WifiHelper.isConnected(network) &&
              row !== elements.infoItem.nextElementSibling) {
            list.insertBefore(row, elements.infoItem.nextElementSibling);
          }
        });

        // display a "no networks found" message if necessary
        rows.forEach(function(row) {
          if (row.classList.contains('explanation') &&
              (isFirst || keys.length)) {
            row.remove();
          }
        });
        if (!Object.keys(this._index).length) {
          list.insertBefore(WifiUtils.newExplanationItem('noNetworksFound'),
            elements.scanItem);
        }
      },
      _rows: function() {
        return Array.from(list.querySelectorAll('li:not([data-state])'));
      },
      get isEmpty() {
        return !Object.keys(this._index).length;
      },
      scan: function() {
        window.performance.measure('settingsPanelWifiVisible', 'wifiListStart');

        // scan wifi networks and display them in the list
        var self = this;
        if (this._scanning) {
          return;
        }

        // stop auto-scanning if wifi disabled or the app is hidden
        if (!wifiManager.enabled || document.hidden) {
          this._scanning = false;
          return;
        }

        this._scanning = true;
        var isFirst = this.isEmpty;
        var req = WifiHelper.getAvailableAndKnownNetworks(isFirst);

        req.onsuccess = function onScanSuccess() {
          var found = {};
          req.result.forEach(function(network) {
            var key = WifiUtils.getNetworkKey(network);
            var other = found[key];
            // keep connected network first, or select the highest strength
            if (!other || network.connected || (!other.connected &&
                network.relSignalStrength > other.relSignalStrength)) {
              found[key] = network;
            }
          });
          self._merge(found);

          // display the "Search Again" button
          list.dataset.state = 'ready';

          window.performance.measure('settingsPanelWifiReady', 'wifiListStart');

          // auto-rescan if requested
          if (isFirst) {
            window.setTimeout(self.scan.bind(self), 1000);
          } else if (self._autoscan) {
            window.setTimeout(self.scan.bind(self), self._scanRate);
          }

          self._scanning = false;

          SpatialNavigationHelper.makeFocusable();
        };

        req.onerror = function onScanError(error) {
          // always try again.
          self._scanning = false;

          window.performance.measure('settingsPanelWifiReady', 'wifiListStart');

          window.setTimeout(self.scan.bind(self), self._scanRate);

          SpatialNavigationHelper.makeFocusable();
        };
      },
      getWpsAvailableNetworks: function() {
        // get WPS available networks
        var ssids = Object.getOwnPropertyNames(this._networks);
        var wpsAvailableNetworks = [];
        for (var i = 0; i < ssids.length; i++) {
          var network = this._networks[ssids[i]];
          if (WifiHelper.isWpsAvailable(network)) {
            wpsAvailableNetworks.push(network);
          }
        }
        return wpsAvailableNetworks;
      },
      set autoscan(value) {
        this._autoscan = value;
      },
      get autoscan() {
        return this._autoscan;
      },
      get scanning() {
        return this._scanning;
      },
      _toggleNetwork: function(network) {
        var self = this;

        var keys = WifiHelper.getSecurity(network);
        var security = (keys && keys.length) ? keys.join(', ') : '';
        var sl = WifiHelper.getSignalLevel(network);

        if (WifiHelper.isConnected(network)) {
          // online: show status + offer to disconnect
          DialogService.show('wifi-status', {
            sl: sl,
            network: network,
            security: security,
          }).then(function(result) {
            var type = result.type;
            if (type === 'submit') {
              WifiContext.forgetNetwork(network, function() {
                self.scan();
              });
            }
          });
        } else if (network.password && (network.password == '*')) {
          // offline, known network (hence the '*' password value):
          // no further authentication required.
          WifiHelper.setPassword(network);
          WifiContext.associateNetwork(network);
        } else {
          // offline, unknown network: propose to connect
          var key = WifiHelper.getKeyManagement(network);
          switch (key) {
            case 'WEP':
            case 'WPA-PSK':
            case 'WPA-EAP':
              DialogService.show('wifi-auth', {
                sl: sl,
                security: security,
                network: network,
              }).then(function(result) {
                var type = result.type;
                var authOptions = result.value;
                if (type === 'submit') {
                  WifiHelper.setPassword(
                    network,
                    authOptions.password,
                    authOptions.identity,
                    authOptions.eap,
                    authOptions.authPhase2,
                    authOptions.certificate
                  );
                  WifiContext.associateNetwork(network);
                }
              });
              break;
            default:
              WifiContext.associateNetwork(network);
              break;
          }
        }
      }
    };

    // networkStatus has one of the following values:
    // connecting, associated, connected, connectingfailed, disconnected.
    // What an event writes into a row holds until the next search.
    var refreshLater = function() {
      wifiNetworkList._rows().forEach(function(row) {
        if (row.classList.contains('active')) {
          delete row.dataset.look;
        }
      });
    };

    WifiContext.addEventListener('wifiEnabled', function(event) {
      WifiUtils.updateListItemStatus({
        listItems: wifiNetworkList._index,
        activeItemDOM: list.querySelector('.active'),
        network: event.network,
        networkStatus: event.status
      });
    });

    WifiContext.addEventListener('wifiStatusChange', function(event) {
      refreshLater();
      WifiUtils.updateListItemStatus({
        listItems: wifiNetworkList._index,
        activeItemDOM: list.querySelector('.active'),
        network: event.network,
        networkStatus: event.status
      });
      refreshLater();
    });

    WifiContext.addEventListener('wifiConnectionInfoUpdate', function(event) {
      WifiUtils.updateNetworkSignal(event.network, event.relSignalStrength);
    });

    WifiContext.addEventListener('wifiNetworkForgotten', event => {
      var networkKey = WifiUtils.getNetworkKey(event.network);
      var forgottenNetwork = wifiNetworkList._networks[networkKey];
      if (forgottenNetwork) {
        forgottenNetwork.password = '';
      }
    });

    return wifiNetworkList;
  };

  return WifiNetworkList;
});
