#!/usr/bin/env node
/* Drives a running Anser through Marionette (start it with ANSER_ARGS=--marionette).
 *
 *   node tools/anser.mjs shot out.png        save what the screen shows
 *   node tools/anser.mjs tap x y [ms]        tap, or press for longer
 *   node tools/anser.mjs swipe x1 y1 x2 y2 [ms]
 *   node tools/anser.mjs down x y              put a finger down; "up x y" lifts it
 *   node tools/anser.mjs js 'return ...'     run code in the system app
 *   node tools/anser.mjs chrome 'return ...' run code in the engine's shell window
 *   node tools/anser.mjs app settings 'return ...'   run code in an open app
 *   node tools/anser.mjs wait ms
 * Several commands can be chained with "--".
 *
 * "shot" draws the page anew. What is half see-through in an app, such as a switch
 * that is off limits, is then cut off at the bottom; on the display it is whole.
 * phone/tests/frames.sh shows what the display really gets.
 */
import net from 'node:net';
import fs from 'node:fs';

const PORT = Number(process.env.MARIONETTE_PORT || 2828);
const sleep = ms => new Promise(done => setTimeout(done, ms));

const socket = net.connect(PORT, '127.0.0.1');
await new Promise((ok, fail) => {
  socket.once('connect', ok);
  socket.once('error', fail);
});
let buffer = Buffer.alloc(0);
let waiting = null;
socket.on('data', chunk => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const colon = buffer.indexOf(58);
    const size = Number(buffer.subarray(0, colon));
    if (colon < 0 || buffer.length < colon + 1 + size) {
      return;
    }
    const message = JSON.parse(buffer.subarray(colon + 1, colon + 1 + size));
    buffer = buffer.subarray(colon + 1 + size);
    if (Array.isArray(message) && waiting) {
      waiting(message);
    }
  }
});

let id = 0;
async function send(name, params = {}) {
  const text = JSON.stringify([0, ++id, name, params]);
  const reply = new Promise(done => { waiting = done; });
  socket.write(`${Buffer.byteLength(text)}:${text}`);
  const [, , error, result] = await reply;
  if (error) {
    throw new Error(`${error.error || ''} ${error.message || JSON.stringify(error)}`);
  }
  return result && 'value' in result ? result.value : result;
}

// Runs in the shell window. `sys` is the system app's window.
const run = (code, args = []) => send('WebDriver:ExecuteAsyncScript', {
  script: `const done = arguments[arguments.length - 1];
    const sys = document.getElementById('systemapp').contentWindow;
    (async (...args) => { ${code} })(...arguments).then(
      v => done({ v }), e => done({ e: String(e) + ' ' + (e && e.stack) }));`,
  args, newSandbox: true, sandbox: 'system', scriptTimeout: 20000
}).then(({ v, e }) => {
  if (e) {
    throw new Error(e);
  }
  return v;
});

// Native input, so that taps and scrolls are recognised as from a finger.
const TOUCH = `
  const box = document.getElementById('systemapp').getBoundingClientRect();
  const utils = window.windowUtils;
  const ratio = window.devicePixelRatio;
  const point = (state, x, y) => utils.sendNativeTouchPoint(7, state,
    Math.round((window.mozInnerScreenX + box.x + x) * ratio),
    Math.round((window.mozInnerScreenY + box.y + y) * ratio),
    state === utils.TOUCH_REMOVE ? 0 : 1, 90, null);
  const pause = ms => new Promise(r => setTimeout(r, ms));`;

const commands = {
  async shot([file]) {
    const data = await run(`
      const frame = document.getElementById('systemapp');
      const box = frame.getBoundingClientRect();
      const bitmap = await window.browsingContext.currentWindowGlobal
        .drawSnapshot(new DOMRect(box.x, box.y, box.width, box.height),
          args[0], 'white');
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      const blob = await canvas.convertToBlob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 32768) {
        text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      }
      return btoa(text);`, [Number(process.env.SCALE || 2)]);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
  },
  tap: ([x, y, ms]) => run(`${TOUCH}
    point(utils.TOUCH_CONTACT, args[0], args[1]);
    await pause(args[2]);
    point(utils.TOUCH_REMOVE, args[0], args[1]);`,
    [x, y, ms || 60].map(Number)),
  down: ([x, y]) => run(`${TOUCH}
    point(utils.TOUCH_CONTACT, args[0], args[1]);`, [x, y].map(Number)),
  up: ([x, y]) => run(`${TOUCH}
    point(utils.TOUCH_REMOVE, args[0], args[1]);`, [x, y].map(Number)),
  swipe: ([x1, y1, x2, y2, ms]) => run(`${TOUCH}
    const [x1, y1, x2, y2, ms] = args;
    point(utils.TOUCH_CONTACT, x1, y1);
    const steps = Math.max(4, Math.round(ms / 16));
    for (let i = 1; i <= steps; i++) {
      await pause(16);
      point(utils.TOUCH_CONTACT, x1 + (x2 - x1) * i / steps,
        y1 + (y2 - y1) * i / steps);
    }
    point(utils.TOUCH_REMOVE, x2, y2);`,
    [x1, y1, x2, y2, ms || 250].map(Number)),
  js: ([code]) => run(`const box = Cu.Sandbox(sys, { sandboxPrototype: sys,
      wantXrays: false, sameZoneAs: sys });
    return await Cu.evalInSandbox('(async () => {' + args[0] + '})()', box);`,
    [code]),
  chrome: ([code]) => run(code),
  app: ([name, code]) => run(`
    // The visible one first, if there are several
    const views = [...sys.document.querySelectorAll('web-view')]
      .sort((a, b) => b.active - a.active);
    const view = views.find(v =>
      // "clock/onring" is the page onring.html of the app "clock"
      // and "localhost:8377" any page of that server
      (v.currentURI || '').includes('//' + args[0].split('/')[0] +
        (args[0].includes(':') ? '' : '.localhost')) &&
      (v.currentURI || '').includes(args[0].split('/').slice(1).join('/')));
    if (!view) { throw new Error(args[0] + ' is not open'); }
    const manager = view.browser.messageManager;
    const id = 'rhea-test-' + Math.random();
    // A sandbox around the page's own objects: not held back by its CSP.
    const script = async (id, code) => {
      let reply;
      try {
        const box = Cu.Sandbox(content, { sandboxPrototype: content,
          wantXrays: false, sameZoneAs: content });
        reply = { v: await Cu.evalInSandbox('(async () => {' + code +
          '})().then(v => JSON.stringify(v))', box) };
      } catch (e) {
        reply = { e: String(e) + ' ' + (e && e.stack) };
      }
      sendAsyncMessage(id, reply);
    };
    const { v, e } = await new Promise(resolve => {
      manager.addMessageListener(id, function got({ data }) {
        manager.removeMessageListener(id, got);
        resolve(data);
      });
      manager.loadFrameScript('data:;charset=utf-8,' + encodeURIComponent('(' + script +
        ')(' + JSON.stringify(id) + ',' + JSON.stringify(args[1]) + ')'),
        false);
    });
    if (e) { throw new Error(e); }
    return v === undefined ? null : JSON.parse(v);`, [name, code]),
  wait: ([ms]) => sleep(Number(ms))
};

try {
  // The server greets first; its reply is not an answer to a command.
  await send('WebDriver:NewSession', { capabilities: {} });
  await send('Marionette:SetContext', { value: 'chrome' });
  const all = process.argv.slice(2);
  while (all.length) {
    const end = all.indexOf('--');
    const [name, ...args] = all.splice(0, end < 0 ? all.length : end + 1)
      .filter(a => a !== '--');
    const result = await commands[name](args);
    if (result !== undefined && result !== null) {
      console.log(typeof result === 'string' ? result :
        JSON.stringify(result, null, 1));
    }
  }
} catch (e) {
  console.error(e.message.replace(/data:[^,]*,\S+/g, 'test').slice(0, 600));
  process.exitCode = 1;
}
await send('WebDriver:DeleteSession').catch(() => {});
socket.end();
