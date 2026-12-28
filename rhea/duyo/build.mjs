#!/usr/bin/env node
/* Builds Rhea's Duyo apps into out/<app>, where rhea/build/pack.mjs takes them from.
 *
 *   node build.mjs             all of them
 *   node build.mjs clock fm    these
 *   node build.mjs --duyo      none, but brings Duyo up to date for the tests and `npx vite`
 */
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';

const here = import.meta.dirname;
// Its real place: a script of Duyo's that is started through a link takes itself for a library and does nothing.
const duyo = existsSync(join(here, '../../src/duyo')) ? realpathSync(join(here, '../../src/duyo')) : '';
const all = readdirSync(join(here, 'apps')).filter((name) => existsSync(join(here, 'apps', name, 'manifest.webapp')));
const onlyDuyo = process.argv.includes('--duyo');
const wanted = process.argv.slice(2).filter((name) => name !== '--duyo');
const unknown = wanted.filter((name) => !all.includes(name));
if (unknown.length) {
  console.error(`No Duyo app: ${unknown.join(', ')}. There are: ${all.join(', ')}`);
  process.exit(1);
}

// The one package the apps use is put together from Duyo's libraries.
if (existsSync(join(duyo, 'packages/duyo/scripts/assemble.mjs'))) {
  execFileSync(process.execPath, [join(duyo, 'packages/duyo/scripts/assemble.mjs')], { stdio: ['ignore', 'ignore', 'inherit'] });
}
if (!existsSync(join(here, 'node_modules'))) {
  execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: here, stdio: 'inherit' });
}

// npm copies a package it installs from a folder, so a change in Duyo has to follow it here.
const installed = join(here, 'node_modules/@duyojs/duyo');
if (existsSync(join(duyo, 'packages/duyo/lib'))) {
  rmSync(join(installed, 'lib'), { recursive: true, force: true });
  for (const part of ['lib', 'package.json']) cpSync(join(duyo, 'packages/duyo', part), join(installed, part), { recursive: true });
  for (const tool of readdirSync(join(installed, 'lib/views/bin'))) chmodSync(join(installed, 'lib/views/bin', tool), 0o755);
}

if (onlyDuyo) process.exit(0);

const queue = wanted.length ? wanted : all;
let failed = false;
async function work() {
  for (let app = queue.shift(); app; app = queue.shift()) {
    const name = app;
    await new Promise((resolve) => {
      execFile(process.execPath, [join(here, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn'],
        { cwd: here, env: { ...process.env, APP: name } }, (error, stdout, stderr) => {
          failed ||= !!error;
          console.log(`${error ? 'FAILED' : 'built'} ${name}${stdout || stderr ? `\n${stdout}${stderr}` : ''}`);
          resolve();
        });
    });
  }
}
await Promise.all(Array.from({ length: Math.max(1, Math.min(4, cpus().length >> 1)) }, work));
process.exit(failed ? 1 : 0);
