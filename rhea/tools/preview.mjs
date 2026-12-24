#!/usr/bin/env node
/* Shows packed Rhea apps in an ordinary browser, one app at a time.
 *
 *   node tools/preview.mjs [profile] [port]
 *   then open  http://settings.localhost:8082/index.html
 *
 * For design work only: a stand-in replaces the engine's RheaBus, so
 * settings are kept per page load and apps cannot open each other.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);
const profile = path.resolve(process.argv[2] || path.join(root, 'run/profile'));
const port = Number(process.argv[3] || 8082);

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webapp': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.gif': 'image/gif', '.ttf': 'font/ttf', '.woff': 'font/woff',
  '.ogg': 'audio/ogg', '.opus': 'audio/ogg'
};

function mock() {
  const data = name => fs.readFileSync(path.join(profile, 'rhea', name), 'utf8')
    .replaceAll(':8081', ':' + port);
  return `(function() {
  const log = window.__previewLog = [];
  const note = (kind, text) => log.push(kind + ' ' + text);
  addEventListener('error', e => note('error', e.message ?
    e.message + ' @' + String(e.filename).replace(/^.*?\\/\\/[^/]*/, '') + ':' +
    e.lineno : 'not loaded: ' + (e.target.src || e.target.href)), true);
  addEventListener('unhandledrejection', e => note('promise',
    (e.reason && (e.reason.message || e.reason.name)) + ' ' +
    ((e.reason && e.reason.stack) || '').split('\\n')[0]));
  const error = console.error;
  console.error = (...args) => {
    note('console', args.map(String).join(' '));
    error.apply(console, args);
  };
  const registry = ${data('registry.json')}.apps;
  const settings = ${data('settings-default.json')};
  let push = () => {};
  const ops = {
    'hello': () => ({}),
    'settings.get': ({ name }) => name === '*' ? settings :
      name in settings ? { [name]: settings[name] } : {},
    'settings.set': ({ values }) => {
      Object.assign(settings, values);
      setTimeout(() => push({ type: 'settings-change', values }), 0);
    },
    'contacts.list': () => [], 'alarm.list': () => [],
    'storage.list': () => [], 'storage.space': () => ({ used: 0, free: 1e10 }),
    'message.listen': () => {}, 'connect': () => [],
    'data.open': ({ name }) => registry.filter(app =>
      (app.manifest['datastores-owned'] || {})[name]).map(app =>
      ({ name, owner: app.manifestURL, readOnly: false, revisionId: 'r' })),
    'data.read': () => ({ records: [], revisionId: 'r' }),
    'data.get': ({ ids }) => ids.map(() => undefined),
    'data.write': ({ id }) => ({ id: id || 1, done: true, revisionId: 'r' })
  };
  window.__rheaBus = {
    call: async (op, args) => {
      if (!ops[op]) { throw new Error('PREVIEW: no ' + op); }
      return structuredClone(ops[op](args));
    },
    listen: fn => { push = fn; },
    apps: () => registry,
    pending: () => ({})
  };
})();`;
}

http.createServer((req, res) => {
  const app = (req.headers.host || '').split('.')[0];
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/rhea-mock.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' });
    res.end(mock());
    return;
  }
  const base = path.join(profile, 'webapps', app);
  const file = path.join(base, decodeURIComponent(url.pathname));
  if (!/^[\w-]+$/.test(app) || !file.startsWith(base + path.sep) ||
      !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end();
    return;
  }
  const type = TYPES[path.extname(file)] || 'application/octet-stream';
  let body = fs.readFileSync(file);
  if (/html|css|javascript|json/.test(type)) {
    body = body.toString('utf8').replaceAll(':8081', ':' + port);
    if (type === 'text/html') {
      body = body.replace('<script src="/rhea/compat.js">',
        '<script src="/rhea-mock.js"></script>$&');
    }
  }
  res.writeHead(200, {
    'Content-Type': type, 'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}).listen(port, '127.0.0.1', () =>
  console.log(`http://<app>.localhost:${port}/ from ${profile}`));
