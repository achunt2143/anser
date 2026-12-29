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
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const rhea = path.resolve(new URL('..', import.meta.url).pathname);
const anser = path.dirname(rhea);
const profile = path.resolve(process.argv[2] || path.join(anser, 'run/profile'));
const run = path.dirname(profile);
const stage = process.env.RHEA_STAGE || path.join(rhea, 'build_stage');
const port = process.env.RHEA_PORT || '8081';

const originOf = name => `http://${name}.localhost:${port}`;
const CHROME = 'chrome://system/content';
const TEXT = new Set(['.html', '.js', '.css', '.webapp', '.json']);
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));

const appsIn = folder => !fs.existsSync(folder) ? [] :
  fs.readdirSync(folder).filter(name =>
    fs.existsSync(path.join(folder, name, 'manifest.webapp')));

// Apps written with Duyo (rhea/duyo) take the place of Gaia's. They bring
// Rhea's look themselves. GAIA_APPS="clock fm" packs Gaia's of these instead.
const duyoOut = path.join(rhea, 'duyo/out');
const gaiaOnly = new Set((process.env.GAIA_APPS || '').split(/\s+/));
const duyoApps = new Set(appsIn(duyoOut).filter(name => !gaiaOnly.has(name)));
const apps = [...new Set([...appsIn(stage), ...duyoApps])].sort();
const folderOf = name => path.join(duyoApps.has(name) ? duyoOut : stage, name);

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

// The parts of the compatibility layer that only some apps need, by what their
// manifests ask for. The system app uses everything but the camera.
const COMPAT = [
  ['compat.js', () => true],
  ['compat-bluetooth.js', (asks, app) => asks.bluetooth],
  ['compat-camera.js', (asks, app) => asks.camera && app !== 'system'],
  ['compat-radio.js', asks => asks.fmradio],
  ['compat-socket.js', asks => asks['tcp-socket']],
  ['compat-nfc.js', (asks, app) => app === 'system' || app === 'settings'],
  ['compat-finger.js', (asks, app) => asks.fingerprint || app === 'system'],
  ['compat-phone.js', (asks, app) => app === 'system' || ['telephony', 'sms',
    'mobileconnection', 'voicemail', 'cellbroadcast'].some(p => asks[p])],
  ['compat-system.js', (asks, app) => app === 'system']
];
const compatOf = new Map(); // app -> its files

function inject(html, app) {
  const isSystem = app === 'system';
  const base = isSystem ? `${CHROME}/rhea/` : '/rhea/';
  if (!compatOf.has(app)) {
    const file = path.join(folderOf(app), 'manifest.webapp');
    const asks = fs.existsSync(file) &&
      JSON.parse(fs.readFileSync(file, 'utf8')).permissions || {};
    compatOf.set(app, COMPAT.filter(([, needs]) => needs(asks, app)));
  }
  let tags = compatOf.get(app)
    .map(([name]) => `<script src="${base}${name}"></script>`).join('');
  if (isSystem) {
    tags += '<script type="module" ' +
      'src="chrome://b2g/content/embedding/web-embedder.sys.mjs"></script>';
  }
  if (/<head(?=[\s>])[^>]*>/i.test(html)) {
    html = html.replace(/<head(?=[\s>])[^>]*>/i, head => head + tags);
    if (duyoApps.has(app)) {
      return html;
    }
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
// Each use becomes the accent of the app it is in. Labels are upright: only
// titles slant, and skin.css sets those.
function recolour(css) {
  return css
    .replace(/#(?:00aacc|00a5c5|00abcc|00d3ff|00c3f3|00aac5|00aacb|00abcd|00caf2|01c5ed|008eab|0ac)\b/gi,
      'var(--rh-accent, #006b85)')
    .replace(/#(?:b2f2ff|97cbd5)\b/gi, 'var(--rh-accent-soft, #d4eef4)')
    .replace(/(font-style:\s*)italic\b/g, '$1normal');
}

// Apps that are dark by design, or that draw over pictures.
const ALWAYS_DARK = new Set(['system', 'homescreen', 'camera', 'gallery',
  'video', 'music', 'fm', 'clock', 'keyboard', 'emergency-call', 'fl']);

// The other apps have light pages and, when the user asks for it, dark ones.
// Their plain greys get the names that skin/skin.css has for both.
const GREYS = [
  [/^background(?:-color)?$/, [
    [/#fff(?:fff)?\b|\bwhite\b/gi, 'var(--rh-bg, #fff)'],
    [/#(?:f[0-9a-f]f[0-9a-f]f[0-9a-f]|e[0-9a-f]e[0-9a-f]e[0-9a-f]|eee|f4f4f4|d8d8d8)\b/gi,
      'var(--rh-strip, #eef2f4)']
  ]],
  [/^color$/, [
    [/#(?:000000|000|333333|333|222|2d2d2d|4d4d4d)\b|\bblack\b/gi,
      'var(--rh-text, #14232b)'],
    [/#(?:858585|5f5f5f|707070|505859|a6a6a6|6a6a6a|666|777|888|999|868686)\b/gi,
      'var(--rh-text-2, #52626b)']
  ]],
  [/^border(?!.*radius)/, [
    [/#(?:e7e7e7|c7c7c7|dfdfdf|d8d8d8|ccc|ddd|eee|cccccc|dddddd|a6a6a6)\b/gi,
      'var(--rh-line, #d9e1e5)']
  ]]
];

function nameGreys(css) {
  return css.replace(
    /(^|[;{\s])(background(?:-color)?|color|border[a-z-]*)(\s*:\s*)([^;{}]*)/g,
    (whole, before, property, colon, value) => {
      const rules = GREYS.find(([name]) => name.test(property));
      if (!rules || /url\(|var\(/.test(value)) {
        return whole;
      }
      return before + property + colon + rules[1].reduce(
        (text, [grey, name]) => text.replace(grey, name), value);
    });
}

// Gaia's components put a <style scoped> into the page, for what is inside of
// them. Engines forgot that attribute, so without this a page takes on the
// looks of the first dialog it opens. outside.css is the component's style.css
// with every selector kept to the component; ":where" adds no weight.
function keepTo(tag, css) {
  const only = selector => {
    const [, plain, pseudo] =
      /^(.*?)(::[a-z-]+.*|:(?:before|after)\b.*)?$/s.exec(selector.trim());
    return `${plain}:where(${tag}, ${tag} *)${pseudo || ''}`;
  };
  const list = selectors => {
    const parts = [''];
    let depth = 0;
    for (const c of selectors) {
      depth += c === '(' || c === '[' ? 1 : c === ')' || c === ']' ? -1 : 0;
      if (c === ',' && !depth) {
        parts.push('');
      } else {
        parts[parts.length - 1] += c;
      }
    }
    return parts.map(only).join(', ');
  };
  const rules = text => {
    let out = '', start = 0;
    while (start < text.length) {
      const open = text.indexOf('{', start);
      if (open < 0) {
        return out + text.slice(start);
      }
      let end = open + 1;
      for (let depth = 1; depth && end < text.length; end++) {
        depth += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0;
      }
      let head = text.slice(start, open);
      const statements = head.lastIndexOf(';') + 1; // @import, @charset
      out += head.slice(0, statements);
      head = head.slice(statements).trim();
      const body = text.slice(open + 1, end - 1);
      out += /^@(media|supports)/.test(head) ? `${head} {${rules(body)}}\n` :
        head.startsWith('@') ? `${head} {${body}}\n` :
          `${list(head)} {${body}}\n`;
      start = end;
    }
    return out;
  };
  return rules(css.replace(/\/\*.*?\*\//gs, ''));
}

function transform(text, file, app) {
  const extension = path.extname(file);
  const isSystem = app === 'system';
  if (duyoApps.has(app)) {
    return extension === '.html' ? inject(text, app) :
      extension === '.css' ? text : addresses(text);
  }
  text = addresses(text);
  if (extension === '.css') {
    text = recolour(text);
    if (!ALWAYS_DARK.has(app)) {
      text = nameGreys(text);
    }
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
      const text = transform(fs.readFileSync(source, 'utf8'), source, app);
      fs.writeFileSync(target, text);
      const [, component] = /\/elements\/(gaia_\w+)\/style\.css$/.exec(target) ||
        [];
      if (component) {
        fs.writeFileSync(path.join(to, 'outside.css'),
          keepTo(component.replace(/_/g, '-'), text));
      }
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
  pack(folderOf(name), target, name);
  fs.cpSync(path.join(rhea, 'compat'), path.join(target, 'rhea'),
    { recursive: true });
  for (const part of duyoApps.has(name) ? ['icons'] : ['skin.css',
    `apps/${name}.css`, 'icons', 'brand', `images/${name}`]) {
    const from = path.join(rhea, 'skin', part);
    if (fs.existsSync(from)) {
      const to = path.join(target, 'rhea/skin', part);
      fs.cpSync(from, to, { recursive: true });
      if (part.startsWith('apps/')) {
        // Rules here win over the app's own, whatever classes those use.
        fs.writeFileSync(to, fs.readFileSync(to, 'utf8')
          .replace(/\bhtml((?:\[[^\]]*\]|\.[\w-]+)*) body\b/g,
            ':is(html, #rh)$1 body'));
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
  path.join(process.env.RHEA_OUT || path.join(anser, 'out'),
    'gaia-profile/settings.json'), 'utf8')));
Object.assign(settings, JSON.parse(addresses(fs.readFileSync(
  path.join(rhea, 'build/config/rhea-settings.json'), 'utf8'))));
// What Settings > Device Information says. The engine adds its own version.
// VERSION may be '1.0-beta': the system compares only the number of it.
const version = fs.readFileSync(path.join(rhea, '../VERSION'), 'utf8').trim();
const number = version.replace(/-.*/, '');
let commit = '';
try {
  commit = execFileSync('git', ['describe', '--always', '--dirty', '--exclude=*'],
    { cwd: rhea, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
} catch (e) { /* not from a checkout */ }
Object.assign(settings, {
  'deviceinfo.os': number,
  'deviceinfo.software': `Anser ${version.replace('-', ' ')}`,
  'deviceinfo.build_number': commit
});
settings['wallpaper.image'] = 'data:image/jpeg;base64,' +
  fs.readFileSync(path.join(rhea, 'skin/wallpaper.jpg')).toString('base64');
fs.writeFileSync(path.join(data, 'settings-default.json'),
  JSON.stringify(settings));

// The system app saves the wallpaper at the size of the screen. Where that is
// an earlier default, the new one takes its place; a chosen picture stays.
const EARLIER_WALLPAPERS = [
  'f70b913d94334b2a5b928edd13ceb3d9d3dfad8c',
  'cdd069955c89e3fcfe6fbcf7a441c6e371521cf8'
];
const own = path.join(data, 'settings.json');
if (fs.existsSync(own)) {
  const saved = json(own);
  if (EARLIER_WALLPAPERS.includes(crypto.createHash('sha1')
    .update(String(saved['wallpaper.image'])).digest('hex'))) {
    delete saved['wallpaper.image'];
    delete saved['wallpaper.image.valid'];
    fs.writeFileSync(own + '.new', JSON.stringify(saved));
    fs.renameSync(own + '.new', own);
  }
}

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
user_agent = "Mozilla/5.0 (Mobile; rv:153.0) Gecko/153.0 Firefox/153.0 Anser/${number}"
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
