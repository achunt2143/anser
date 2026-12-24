#!/usr/bin/env node
'use strict';
/*
 * Runs Gaia's own build on Node, with Anser's addresses in place of
 * app://<app>.gaiamobile.org. Output: <out>/gaia-profile and build_stage/.
 *
 *   node build/rhea.js [app-name-or-*]
 */
const path = require('path');
const fs = require('fs');

const GAIA_DIR = path.resolve(__dirname, '..');
const OUT = process.env.RHEA_OUT || path.resolve(GAIA_DIR, '..', 'out');
const APP = process.argv[2] || '*';

// Apps that only make sense with services that no longer exist.
const SKIP = new Set(['marketplace.firefox.com', 'findmydevice', 'sharedtest',
  'fl', 'operatorvariant', 'sync']);

const appDirs = fs.readdirSync(path.join(GAIA_DIR, 'apps'))
  .filter((a) => !SKIP.has(a))
  .map((a) => path.join(GAIA_DIR, 'apps', a))
  .filter((d) => fs.existsSync(path.join(d, 'manifest.webapp')));

const PORT = process.env.RHEA_PORT || '8081';
const config = {
  ADB: 'adb',
  GAIA_DIR,
  PROFILE_DIR: path.join(OUT, 'gaia-profile'),
  PROFILE_FOLDER: 'gaia-profile',
  COREWEBAPPS_DIR: path.join(OUT, 'gaia-profile'),
  STAGE_DIR: path.join(GAIA_DIR, 'build_stage'),
  GAIA_SCHEME: 'http://',
  GAIA_DOMAIN: 'localhost',
  GAIA_PORT: ':' + PORT,
  SYSTEM: 'http://system.localhost:' + PORT,
  DEBUG: '1',            // leaves the staged files unzipped
  LOCAL_DOMAINS: '1',
  DESKTOP: '0',
  DEVICE_DEBUG: '0',
  NO_LOCK_SCREEN: '0',
  SCREEN_TIMEOUT: '0',
  GAIA_LOCALES_PATH: 'locales',
  GAIA_INSTALL_PARENT: '/system/b2g',
  LOCALES_FILE: 'shared/resources/languages.json',
  GAIA_KEYBOARD_LAYOUTS: 'en,emoji,es,de,fr,pt-BR',
  GAIA_KEYBOARD_DOWNLOADABLE_LAYOUTS: 'noPreloadDictRequired',
  GAIA_KEYBOARD_ENABLE_USER_DICT: '1',
  LOCALE_BASEDIR: '',
  BUILD_APP_NAME: APP,
  PRODUCTION: '0',
  GAIA_OPTIMIZE: '0',
  GAIA_DEVICE_TYPE: 'phone',
  GAIA_DEV_PIXELS_PER_PX: '1',
  DOGFOOD: '0',
  OFFICIAL: '0',
  GAIA_DEFAULT_LOCALE: 'en-US',
  GAIA_PRETRANSLATE: '1',
  GAIA_CONCAT_LOCALES: '1',
  GAIA_ENGINE: 'node',
  GAIA_DISTRIBUTION_DIR: path.join(GAIA_DIR, 'distribution'),
  GAIA_APPDIRS: appDirs.join(' '),
  GAIA_ALLAPPDIRS: appDirs.join(' '),
  GAIA_MEMORY_PROFILE: '',
  HARDWARE_COMPOSER: '1',
  NOFTU: '1',
  REMOTE_DEBUGGER: '0',
  TARGET_BUILD_VARIANT: 'user',
  SETTINGS_PATH: 'build/config/custom-settings.json',
  FTU_PING_URL: '',
  KEYBOARD_LAYOUTS_PATH: 'build/config/keyboard-layouts.json',
  CONTACTS_IMPORT_SERVICES_PATH: 'build/config/communications_services.json',
  EMAIL_SERVICES_PATH: '',
  GAIA_APP_TARGET: 'production',
  BUILD_DEBUG: '0',
  VARIANT_PATH: '',
  REBUILD: '1',
  P: '1',
  VERBOSE: '0',
  PERF_LOGGING: '0',
  SHARE_PERF_USAGE: '0',
  DEFAULT_KEYBOAD_SYMBOLS_FONT:
    'shared/style/keyboard_symbols/Keyboard-Symbols.ttf',
  DEFAULT_GAIA_ICONS_FONT: 'shared/elements/gaia-icons/fonts/gaia-icons.ttf',
  RAPTOR: '0',
  RAPTOR_TRANSFORM: '0',
  RAPTOR_TRANSFORMER_PATH: '',
  NGA_SERVICE_WORKERS: '0',
  FIREFOX_SYNC: '0',
  RUN_ON_NODE: '1'
};

process.env.NODE_PATH = path.join(GAIA_DIR, 'build');
process.env.NODE_NO_WARNINGS = '1';
require('module').Module._initPaths();
process.chdir(GAIA_DIR);
fs.mkdirSync(config.PROFILE_DIR, { recursive: true });
fs.mkdirSync(config.STAGE_DIR, { recursive: true });
// build scripts that read the environment instead of the config
for (const k of ['GAIA_DIR', 'STAGE_DIR', 'GAIA_DISTRIBUTION_DIR']) {
  process.env[k] = config[k];
}
console.log(`Building ${appDirs.length} apps (${APP}) into ${OUT}`);
require('./app').execute(config);
