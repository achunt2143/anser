#!/usr/bin/env node
/* One-off source update from Gecko 48 to current web standards.
 *
 * Rewrites removed CSS and shadow DOM syntax in place. Safe to run again:
 * everything it looks for is gone after the first run.
 *
 *   node tools/modernize.mjs [folder ...]     (default: apps shared)
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, extname } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const folders = process.argv.slice(2);

const EVERYWHERE = [
  // Direction-aware styles got their final names.
  [/:-moz-dir\(/g, ':dir('],
  [/\boffset-(inline|block)-(start|end)\b/g, 'inset-$1-$2'],
  [/:-moz-any\(/g, ':is('],
  [/:-moz-full-screen-ancestor\b/g, ':has(:fullscreen)'],
  [/:-moz-full-screen(?!-)/g, ':fullscreen'],
  [/::?-moz-placeholder\b/g, '::placeholder'],
  [/::-moz-selection\b/g, '::selection'],
  [/-moz-calc\(/g, 'calc('],
  // <content> became <slot>. compat.js fills slots from data-select.
  [/<content select=/g, '<slot data-select='],
  [/<content>/g, '<slot>'],
  [/<\/content>/g, '</slot>'],
];

// One selector the parser rejects makes it drop the whole rule.
const CSS_ONLY = [
  [/^[ \t]*[^{},\n]*(::-moz-focus-outer|:-moz-broken)[^{},\n]*,[ \t]*\n/gm, ''],
  [/(^|[\s,}])content(?=\s*[{\[,])/gm, '$1slot'],
];

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'locales') {
        yield* files(path);
      }
    } else if (['.css', '.js', '.html'].includes(extname(entry.name))) {
      yield path;
    }
  }
}

let changed = 0;
for (const folder of folders.length ? folders : ['apps', 'shared']) {
  for (const path of files(join(root, folder))) {
    const before = readFileSync(path, 'utf8');
    const rules = extname(path) === '.css' ?
      EVERYWHERE.concat(CSS_ONLY) : EVERYWHERE;
    const after = rules.reduce((s, [from, to]) => s.replace(from, to), before);
    if (after !== before) {
      writeFileSync(path, after);
      changed++;
    }
  }
}
console.log(`${changed} files updated`);
