define(function(require) {
  'use strict';

  var SettingsPanel = require('modules/settings_panel');
  var ScreenLock = require('panels/screen_lock/screen_lock');
  var Fingers = require('panels/screen_lock/fingers');

  return function ctor_screenlock() {
    var screenLock = ScreenLock();

    return SettingsPanel({
      onInit: function(panel) {
        var elements = {
          panel: panel,
          lockscreenEnable: panel.querySelector('.lockscreen-enable'),
          passcodeEnable: panel.querySelector('.passcode-enable'),
          passcodeEditButton: panel.querySelector('.passcode-edit')
        };
        screenLock.onInit(elements);
        this._fingers = Fingers(panel, screenLock);
      },
      onHide: function() {
        this._fingers.stop();
      }
    });
  };
});
