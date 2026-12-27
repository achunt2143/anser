/* global Service, SettingsListener */
'use strict';

/**
 * Rhea's dark mode for the system app: its own dialogs, and the bars above and
 * below each app. The apps follow the engine, which has the same setting.
 */
window.addEventListener('load', function() {
  SettingsListener.observe('rhea.dark', false, function(dark) {
    document.documentElement.classList.toggle('rh-dark', !!dark);
    Object.values(Service.query('getApps') || {}).forEach(function(app) {
      if (app.appChrome && !app.isHomescreen &&
          app.themeColor !== undefined) {
        app.appChrome.setThemeColor(app.themeColor);
      }
    });
  });
});
