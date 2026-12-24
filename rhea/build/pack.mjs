#!/usr/bin/env node
/* Turns the staged apps into a profile the Anser engine can run.
 *
 *   node build/pack.mjs [profile folder]      (default: ../run/profile)
 *
 * Writes   webapps/<app>/        the apps, with this build's addresses
 *          rhea/registry.json    the app list for the engine's RheaBus
 *          rhea/settings-default.json
 *          user.js               engine preferences
 * and, next to the profile,   daemon.toml   for the api-daemon.
 * User data in the profile (settings, contacts, sdcard) is left alone.
 */
import fs from 'node:fs';
import path from 'node:path';

const rhea = path.resolve(new URL('..', import.meta.url).pathname);
const anser = path.dirname(rhea);
const profile = path.resolve(process.argv[2] || path.join(anser, 'run/profile'));
const run = path.dirname(profile);
const stage = path.join(rhea, 'build_stage');
const port = process.env.RHEA_PORT || '8081';

const originOf = name => `http://${name}.localhost:${port}`;
const CHROME = 'chrome://system/content';
const TEXT = new Set(['.html', '.js', '.css', '.webapp', '.json']);
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));

const apps = fs.readdirSync(stage).filter(name =>
  fs.existsSync(path.join(stage, name, 'manifest.webapp')));

// app://clock.gaiamobile.org and http://clock.localhost -> this build's port
function addresses(text) {
  return text.replace(
    /\b(?:app|http):\/\/([a-z][\w-]*)\.(?:gaiamobile\.org|localhost)(?::8080)?(?![\w.:-])/g,
    (all, name) => name === 'theme' ? originOf('default_theme') :
      apps.includes(name) ? originOf(name) : all);
}

// The system app is not served over http, so /paths need its chrome address.
const systemFolders = fs.readdirSync(path.join(stage, 'system'),
  { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);
// (but not where the code adds them to another app's address).
const absolute = new RegExp(
  `(?<!\\+\\s*)(['"\`(])/((?:${systemFolders.join('|')})/|[\\w-]+\\.html\\b)`, 'g');

function systemPaths(text, extension) {
  text = text
    .replaceAll(`${originOf('default_theme')}/shared/elements/gaia-theme/`,
      `${CHROME}/theme/gaia-theme/`)
    .replace(absolute, `$1${CHROME}/$2`);
  if (extension === '.js') {
    text = text.replace(
      /\b(?:(?:window|document)\.)?location\.(origin|protocol|hostname|host|port)\b/g,
      'systemLocation.$1');
  }
  return text;
}

const COMPAT = ['compat.js'];
const COMPAT_SYSTEM = ['compat.js', 'compat-system.js'];
const COMPAT_CAMERA = ['compat-camera.js'];

const usesCamera = new Map(); // app -> whether its manifest asks for it

function inject(html, app) {
  const isSystem = app === 'system';
  const base = isSystem ? `${CHROME}/rhea/` : '/rhea/';
  if (!usesCamera.has(app)) {
    const file = path.join(stage, app, 'manifest.webapp');
    usesCamera.set(app, fs.existsSync(file) && 'camera' in
      (JSON.parse(fs.readFileSync(file, 'utf8')).permissions || {}));
  }
  let tags = [...(isSystem ? COMPAT_SYSTEM : COMPAT),
    ...(usesCamera.get(app) && !isSystem ? COMPAT_CAMERA : [])]
    .map(name => `<script src="${base}${name}"></script>`).join('');
  if (isSystem) {
    tags += '<script type="module" ' +
      'src="chrome://b2g/content/embedding/web-embedder.sys.mjs"></script>';
  }
  if (/<head(?=[\s>])[^>]*>/i.test(html)) {
    html = html.replace(/<head(?=[\s>])[^>]*>/i, head => head + tags);
    // The skin comes last, so that it wins over the app's own styles.
    const styles = ['skin.css', `apps/${app}.css`]
      .filter(name => fs.existsSync(path.join(rhea, 'skin', name)))
      .map(name => `<link rel="stylesheet" href="${base}skin/${name}">`)
      .join('');
    return html.replace(/<\/head>/i, end => styles + end);
  }
  // Fragments that are loaded into another page already have a compat script.
  return html;
}

// Gaia writes its cyan and its slanted labels out in some forty stylesheets.
// Each use becomes the accent of the app it is in, and upright.
function recolour(css) {
  return css
    .replace(/#(?:00aacc|00a5c5|00abcc|00d3ff|00c3f3|00aac5|00aacb|00abcd|00caf2|01c5ed|008eab|0ac)\b/gi,
      'var(--rh-accent, #4357e8)')
    .replace(/#(?:b2f2ff|97cbd5)\b/gi, 'var(--rh-accent-soft, #dfe3fb)')
    .replace(/(font-style:\s*)italic\b/g, '$1normal');
}

function transform(text, file, app) {
  const extension = path.extname(file);
  const isSystem = app === 'system';
  text = addresses(text);
  if (extension === '.css') {
    text = recolour(text);
  }
  // Gecko has its own meaning for this one in privileged pages.
  text = text.replace(/(rel=\\?["'])localization(\\?["'])/g, '$1rhea-l10n$2')
    .replace(/case 'localization':/g, "case 'rhea-l10n':");
  if (isSystem) {
    text = systemPaths(text, extension);
  }
  return extension === '.html' ? inject(text, app) : text;
}

function pack(from, to, app) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) {
      pack(source, target, app);
    } else if (TEXT.has(path.extname(entry.name))) {
      fs.writeFileSync(target,
        transform(fs.readFileSync(source, 'utf8'), source, app));
    } else {
      fs.copyFileSync(source, target);
    }
  }
}

// Rhea's own icons, by app or by entry point (Phone and Contacts).
function useIcons(file, app) {
  const manifest = json(file);
  const drawn = name =>
    fs.existsSync(path.join(rhea, 'skin/icons', `${name}.svg`)) &&
    { 284: `/rhea/skin/icons/${name}.svg` };
  if (manifest.icons) {
    manifest.icons = drawn(app) || manifest.icons;
  }
  for (const [name, entry] of Object.entries(manifest.entry_points || {})) {
    if (entry.icons) {
      entry.icons = drawn(name) || entry.icons;
    }
  }
  fs.writeFileSync(file, JSON.stringify(manifest));
}

const webapps = path.join(profile, 'webapps');
fs.rmSync(webapps, { recursive: true, force: true });
const registry = [];
for (const name of apps) {
  const target = path.join(webapps, name);
  pack(path.join(stage, name), target, name);
  fs.cpSync(path.join(rhea, 'compat'), path.join(target, 'rhea'),
    { recursive: true });
  for (const part of ['skin.css', `apps/${name}.css`, 'icons', 'brand',
    `images/${name}`]) {
    const from = path.join(rhea, 'skin', part);
    if (fs.existsSync(from)) {
      const to = path.join(target, 'rhea/skin', part);
      fs.cpSync(from, to, { recursive: true });
      if (part.startsWith('apps/')) {
        // Rules here win over the app's own, whatever classes those use.
        fs.writeFileSync(to, fs.readFileSync(to, 'utf8')
          .replace(/\bhtml(\[[^\]]*\])? body\b/g, ':is(html, #rh)$1 body'));
      }
    }
  }
  const manifest = path.join(target, 'manifest.webapp');
  useIcons(manifest, name);
  registry.push({
    name,
    origin: originOf(name),
    manifestURL: `${originOf(name)}/manifest.webapp`,
    installTime: Math.round(fs.statSync(manifest).mtimeMs),
    manifest: json(manifest)
  });
}
fs.cpSync(path.join(webapps, 'default_theme/shared/elements/gaia-theme'),
  path.join(webapps, 'system/theme/gaia-theme'), { recursive: true });

const data = path.join(profile, 'rhea');
fs.mkdirSync(path.join(data, 'sdcard'), { recursive: true });
fs.writeFileSync(path.join(data, 'registry.json'),
  JSON.stringify({ apps: registry }));

const settings = JSON.parse(addresses(fs.readFileSync(
  path.join(anser, 'out/gaia-profile/settings.json'), 'utf8')));
Object.assign(settings, json(path.join(rhea, 'build/config/rhea-settings.json')));
settings['wallpaper.image'] = 'data:image/jpeg;base64,' +
  fs.readFileSync(path.join(rhea, 'skin/wallpaper.jpg')).toString('base64');
fs.writeFileSync(path.join(data, 'settings-default.json'),
  JSON.stringify(settings));

const prefs = json(path.join(rhea, 'build/config/rhea-prefs.json'));
prefs['rhea.port'] = Number(port);
fs.writeFileSync(path.join(profile, 'user.js'), Object.entries(prefs)
  .map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});\n`)
  .join(''));

// ---- api-daemon: serves the apps, and later the device services -----------

const daemon = path.join(run, 'daemon');
for (const name of ['apps', 'apps-data', 'content', 'dweb', 'remote', 'log']) {
  fs.mkdirSync(path.join(daemon, name), { recursive: true });
}
fs.writeFileSync(path.join(daemon, 'apps/webapps.json'), '[]\n');
const remote = path.join(daemon, 'remote/config.toml');
if (!fs.existsSync(remote)) {
  fs.writeFileSync(remote, '');
}
const theme = originOf('default_theme');
fs.writeFileSync(path.join(run, 'daemon.toml'), `[general]
host = "127.0.0.1"
port = ${port}
message_max_time = 10
verbose_log = false
log_path = "${daemon}/log"
remote_services_config = "${remote}"
remote_services_path = "${daemon}/remote"

[http]
root_path = "${anser}/src/api-daemon/prebuilts/http_root"

[vhost]
root_path = "${webapps}"
csp = "default-src * data: blob:; script-src 'self' blob:; object-src 'none'; style-src 'self' 'unsafe-inline' ${theme}"
report_csp = false

[apps_service]
root_path = "${daemon}/apps"
data_path = "${daemon}/apps-data"
uds_path = "${daemon}/apps.sock"
cert_type = "test"
updater_socket = "${daemon}/updater.sock"
user_agent = "Mozilla/5.0 (Mobile; rv:123.0) Gecko/123.0 Firefox/123.0 Anser/0.1"
allow_remove_preloaded = false

[procmanager_service]
socket_path = "${daemon}/procmanager.sock"
hints_path = "${daemon}/prochints.dat"

[content_manager]
storage_path = "${daemon}/content"
metadata_cache_capacity = 250

[dweb]
storage_path = "${daemon}/dweb"
`);
console.log(`Packed ${registry.length} apps into ${profile}`);
