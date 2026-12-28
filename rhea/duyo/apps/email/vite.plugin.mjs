/** Puts Gaia's mail engine (rhea/apps/email/js/ext) into two files: engine.js for the page, and engine-worker.js, which does the work.
 *
 * It is some 120 parts that ask for each other by AMD's names. Here every name is looked up once, so that the phone neither
 * searches nor loads them one by one. A part runs when it is first asked for: most people have no ActiveSync.
 */
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, resolve } from 'node:path';

import { transformSync } from 'esbuild';

const mail = resolve(import.meta.dirname, '../../../apps/email');
const base = join(mail, 'js/ext');

/** From Gaia's worker-config.js: names that are not where the file is, and one part that two others know by another name. */
const PLACES = {
  bleach: 'ext/bleach.js/lib/bleach',
  'imap-formal-syntax': 'ext/imap-handler/src/imap-formal-syntax',
  'smtpclient-response-parser': 'ext/smtpclient/src/smtpclient-response-parser',
  wbxml: 'ext/activesync-lib/wbxml/wbxml',
  'activesync/codepages': 'ext/activesync-lib/codepages',
  'activesync/protocol': 'ext/activesync-lib/protocol',
  'wo-imap-handler': 'ext/imap-handler/src/imap-handler',
};
const NICKNAMES = { 'ext/browserbox': { axe: 'axeshim-browserbox' }, 'ext/browserbox-imap': { axe: 'axeshim-browserbox' }, 'ext/smtpclient/src/smtpclient': { axe: 'axeshim-smtpclient' } };

const exists = (id) => existsSync(join(base, `${id}.js`));

/** The file, without ".js", that a part means by a name; null if there is none. */
function find(name, from) {
  const real = NICKNAMES[from]?.[name] ?? name;
  const tries = real.startsWith('.') ? [normalize(join(dirname(from), real)), normalize(real), `ext/${normalize(real)}`] : [];
  const place = Object.keys(PLACES).find((start) => real === start || real.startsWith(`${start}/`));
  if (place) tries.push(PLACES[place] + real.slice(place.length));
  tries.push(real, `ext/${real}`);
  return tries.find(exists) ?? null;
}

/** What a part may ask for: the lists of define([...]) and require([...]), and every require('...'). */
function askedFor(code) {
  const bare = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const names = new Set();
  for (const [, list] of bare.matchAll(/\b(?:define|require)\(\s*(?:'[^']*',\s*)?\[([^\]]*)\]/g)) for (const [, name] of list.matchAll(/['"]([^'"]+)['"]/g)) names.add(name);
  for (const [, name] of bare.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)) names.add(name);
  return [...names].filter((name) => !['require', 'exports', 'module'].includes(name));
}

/** Everything that `entry` needs, as one script that runs it. */
export function pack(entry, before = '') {
  const parts = new Map();
  const missing = new Set();
  const add = (id) => {
    if (parts.has(id)) return;
    const code = readFileSync(join(base, `${id}.js`), 'utf8');
    const names = {};
    parts.set(id, { code, names });
    for (const name of askedFor(code)) {
      const found = find(name, id);
      if (found) names[name] = found;
      else missing.add(`${name} (in ${id})`);
    }
    Object.values(names).forEach(add);
  };
  add(entry);
  const listed = [...parts].map(([id, { code, names }]) => `${JSON.stringify(id)}: [${JSON.stringify(names)}, function (define, require) {\n${code}\n}]`);
  const script = `${before}
(function (self) {
  var parts = {${listed.join(',\n')}};
  var made = {};
  function get(id) {
    if (made[id]) return made[id].exports;
    if (!parts[id]) throw new Error('The mail engine has no part ' + id);
    var names = parts[id][0], module = (made[id] = { id: id, exports: {}, config: function () { return {}; } }), wanted, make;
    function need(name, then) {
      if (typeof name === 'string') return get(names[name] || name);
      setTimeout(function () { then.apply(null, name.map(need)); }, 0);
    }
    need.toUrl = function () { return '/engine-worker.js'; };
    function define() {
      make = arguments[arguments.length - 1];
      wanted = Array.isArray(arguments[arguments.length - 2]) ? arguments[arguments.length - 2] : ['require', 'exports', 'module'];
    }
    define.amd = {};
    parts[id][1].call(self, define, need);
    var given = typeof make !== 'function' ? make : make.apply(self, wanted.map(function (name) {
      return name === 'require' ? need : name === 'exports' ? module.exports : name === 'module' ? module : need(name);
    }));
    if (given !== undefined) module.exports = given;
    return module.exports;
  }
  self.mailEngine = { api: get(${JSON.stringify(entry)}), part: get };
})(self);`;
  return { script, parts: [...parts.keys()], missing: [...missing] };
}

const ZERO = 'self.setZeroTimeout = function (then) { setTimeout(function () { then(); }, 0); };';
/** It says every step it takes, which costs time and tells the log who writes to whom. */
const QUIET = "self.window = self; ['log', 'info', 'debug'].forEach(function (say) { console[say] = function () {}; }); self.dump = function () {};";

const small = (code) => transformSync(code, { loader: 'js', minifyWhitespace: true, minifySyntax: true, target: 'firefox128', legalComments: 'none' }).code;

export const files = () => ({ 'engine.js': pack('main-frame-setup', ZERO).script, 'engine-worker.js': pack('worker-setup', `${ZERO}\n${QUIET}`).script });

export default function mailEngine() {
  let out = '';
  return {
    name: 'mail-engine',
    configResolved: (config) => void (out = config.build.outDir),
    writeBundle() {
      for (const [name, code] of Object.entries(files())) writeFileSync(join(out, name), small(code));
      cpSync(join(mail, 'autoconfig'), join(out, 'autoconfig'), { recursive: true });
      cpSync(join(mail, 'sounds'), join(out, 'sounds'), { recursive: true });
    },
  };
}

if (process.argv[1] === import.meta.filename) {
  for (const entry of ['main-frame-setup', 'worker-setup']) {
    const { script, parts, missing } = pack(entry);
    console.log(entry, parts.length, 'parts', script.length, 'letters,', small(script).length, 'when small');
    if (missing.length) console.log('  not found:', missing.join(', '));
  }
}
