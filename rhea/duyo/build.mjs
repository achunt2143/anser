#!/usr/bin/env node
/* Builds Rhea's Duyo apps into out/<app>, where rhea/build/pack.mjs takes them from.
 *
 *   node build.mjs             all of them
 *   node build.mjs clock fm    these
 *   node build.mjs --pack      none, but brings the Rhea pack up to date for the tests and `npx vite`
 */
import { execFile, execFileSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, readdirSync, rmSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';

const here = import.meta.dirname;
const pack = join(here, '../../src/duyo-packs/packages/rhea');
const all = readdirSync(join(here, 'apps')).filter((name) => existsSync(join(here, 'apps', name, 'manifest.webapp')));
const onlyPack = process.argv.includes('--pack');
const wanted = process.argv.slice(2).filter((name) => name !== '--pack');
const unknown = wanted.filter((name) => !all.includes(name));
if (unknown.length) {
  console.error(`No Duyo app: ${unknown.join(', ')}. There are: ${all.join(', ')}`);
  process.exit(1);
}

if (!existsSync(join(here, 'node_modules/@duyojs/rhea'))) {
  execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: here, stdio: 'inherit' });
}

// npm copies a package it installs from a folder (.npmrc), so a change in the pack has to follow it here.
const installed = join(here, 'node_modules/@duyojs/rhea');
if (existsSync(join(pack, 'src')) && !lstatSync(installed).isSymbolicLink()) {
  rmSync(join(installed, 'src'), { recursive: true, force: true });
  for (const part of ['src', 'package.json']) cpSync(join(pack, part), join(installed, part), { recursive: true, filter: (path) => !path.includes('__tests__') });
}

if (onlyPack) process.exit(0);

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
