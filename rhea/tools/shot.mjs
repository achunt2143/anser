#!/usr/bin/env node
/* Opens preview pages in headless Firefox, saves screenshots and prints what
 * went wrong.   node tools/shot.mjs <out folder> <app/path> [<app/path> ...]
 * Needs tools/preview.mjs running, and geckodriver.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [out, ...pages] = process.argv.slice(2);
const size = (process.env.SIZE || '390x780').split('x').map(Number);
const script = process.env.JS || '';
const wait = Number(process.env.WAIT || 3000);
const DRIVER = 4455;
const sleep = ms => new Promise(done => setTimeout(done, ms));

// The snap's driver cannot be stopped from outside, so one is kept and reused.
const running = await fetch(`http://127.0.0.1:${DRIVER}/status`)
  .then(res => res.ok, () => false);
if (!running) {
  spawn('geckodriver', ['--port', String(DRIVER), '--websocket-port', '9455'],
    { stdio: 'ignore', detached: true }).unref();
  await sleep(2000);
}
async function rpc(method, url, body) {
  const res = await fetch(`http://127.0.0.1:${DRIVER}${url}`, {
    method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' }
  });
  const { value } = await res.json();
  if (value && value.error) {
    throw new Error(`${value.error}: ${value.message}`);
  }
  return value;
}

let session;
try {
  session = (await rpc('POST', '/session', { capabilities: { alwaysMatch: {
    browserName: 'firefox',
    'moz:firefoxOptions': {
      args: ['-headless'],
      prefs: {
        'dom.w3c_touch_events.enabled': 1, 'dom.meta-viewport.enabled': true,
        'ui.useOverlayScrollbars': 1, 'layout.css.devPixelsPerPx': '2'
      }
    }
  } } })).sessionId;
  const at = `/session/${session}`;
  await rpc('POST', `${at}/window/rect`, { width: size[0], height: size[1] + 85 });
  fs.mkdirSync(out, { recursive: true });
  for (const page of pages) {
    const [app, ...rest] = page.split('/');
    const url = `http://${app}.localhost:8082/${rest.join('/') || 'index.html'}`;
    try {
      await rpc('POST', `${at}/url`, { url });
      await sleep(wait);
      const run = code => rpc('POST', `${at}/execute/sync`,
        { script: code, args: [] });
      if (script) {
        console.log('  js:', JSON.stringify(await run(script)));
        await sleep(700);
      }
      const log = await run('return (window.__previewLog || []).slice(0, 14)');
      const png = await rpc('GET', `${at}/screenshot`);
      const name = page.replace(/[^\w]+/g, '-').replace(/-html$/, '');
      fs.writeFileSync(path.join(out, `${name}.png`),
        Buffer.from(png, 'base64'));
      console.log(`${page}: ${log.length ? '' : 'no errors'}`);
      log.forEach(line => console.log('   ' + line.slice(0, 230)));
    } catch (e) {
      console.log(`${page}: FAILED ${e.message.slice(0, 200)}`);
    }
  }
} finally {
  if (session) {
    await rpc('DELETE', `/session/${session}`).catch(() => {});
  }
}
