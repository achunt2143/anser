/* Rhea compatibility layer, second part: only for the system app.
 *
 * The system app runs as chrome://system/content/ with full privileges. It
 * used to draw apps in <iframe mozbrowser> and to talk to b2g's shell.js by
 * mozChromeEvent and mozContentEvent. Current engines offer <web-view> and
 * WebEmbedder instead. This file connects the two.
 */
/* global Cc, ChromeUtils, Ci, Services */
(function(win) {
  'use strict';

  const { call, ready, define, defineGetter, request, messageHooks, device,
    deviceHooks } =
    win.__rheaCompat;
  const doc = win.document;

  const chromeEvent = detail => win.dispatchEvent(
    new CustomEvent('mozChromeEvent', { detail }));

  // Gaia compares window.location with other apps' addresses. The build
  // points those places here, as this page's real address is chrome://.
  define(win, 'systemLocation', new URL('http://system.localhost:' +
    Services.prefs.getIntPref('rhea.port', 8081) + '/'));

  // Newer engines have a Scheduler of their own. The system app looks for its
  // module of that name first, and would take the engine's for it.
  delete win.Scheduler;

  // ---- The phone's own screen and buttons ----------------------------------

  // As a system of its own, Anser finds these in /run/anser: "backlight", a
  // link to the light's folder; "screen", where it leaves "off" while the
  // panel is to be dark; and "power", for what the phone should do. Inside
  // LuneOS or on a computer there is no such folder.
  const RUN = '/run/anser';
  let light = null;  // the highest value the light takes, once it is known
  const lit = () => light && IOUtils.writeUTF8(RUN + '/backlight/brightness',
    String(screenOn && panelOn ?
      Math.max(Math.round(Math.pow(brightness, 1.7) * light),
        Math.round(light / 100)) : 0), { mode: 'overwrite' })
    .catch(e => console.error('backlight: ' + e));
  const ownSystem = IOUtils.readUTF8(RUN + '/backlight/max_brightness')
    .then(text => {
      light = Number(text);
      IOUtils.remove(RUN + '/screen/off');  // left by an Anser that crashed
      drawVeil();
      lit();
      return true;
    }, () => false);

  let panelOn = true;
  let panelTimer = 0;
  const switchPanel = () => {
    win.clearTimeout(panelTimer);
    if (screenOn) {
      IOUtils.remove(RUN + '/screen/off');
      // The panel needs a moment before it shows a picture worth lighting.
      panelTimer = win.setTimeout(() => { panelOn = true; lit(); }, 90);
    } else {
      panelOn = false;
      lit();
      panelTimer = win.setTimeout(() =>
        IOUtils.writeUTF8(RUN + '/screen/off', ''), 60);
    }
  };

  // ---- Turning the picture with the phone ------------------------------------

  // What stands up while the phone is turned clockwise by 0, 90, 180 and 270
  // degrees. The display program turns the picture the other way, as a file in
  // /run/anser/screen tells it.
  const TURNS = ['portrait-primary', 'landscape-secondary',
    'portrait-secondary', 'landscape-primary'];
  const NAMES = {
    default: [TURNS[0]], portrait: [TURNS[0], TURNS[2]],
    landscape: [TURNS[3], TURNS[1]], natural: [TURNS[0]], any: TURNS
  };
  // Upside down is only for those who ask for it.
  const FREE = [TURNS[0], TURNS[3], TURNS[1]];
  let allowed = NAMES.default;
  let shown = 0;
  let sensing = false;
  let turnFiles = Promise.resolve();
  const turnPicture = () => {
    const sense = allowed.length > 1 && screenOn;
    if (sense !== sensing) {
      sensing = sense;
      call('sensor.use', { kind: 'turn', on: sense }).catch(() => {});
    }
    const held = device('turn');
    const next = typeof held === 'number' && allowed.includes(
      TURNS[held / 90]) ? held / 90 : allowed.includes(TURNS[shown]) ? shown :
      TURNS.indexOf(allowed[0]);
    if (next === shown || next < 0) {
      return;
    }
    const file = turn => `${RUN}/screen/rotate-${(4 - turn) % 4 * 90}`;
    const before = shown;
    shown = next;
    turnFiles = turnFiles.then(async () => {
      if (await ownSystem) {
        if (next) {
          await IOUtils.writeUTF8(file(next), '');
        }
        if (before) {
          await IOUtils.remove(file(before));
        }
      }
    }).catch(e => console.error('turning: ' + e));
  };
  const allow = orientation => {
    const list = [].concat(orientation || []).flatMap(name =>
      NAMES[name] || (TURNS.includes(name) ? [name] : []));
    allowed = orientation ? list.length ? list : NAMES.default : FREE;
    turnPicture();
    return true;
  };
  if (device('sensors')) {
    const screenProto = Object.getPrototypeOf(win.screen);
    define(screenProto, 'mozLockOrientation', allow);
    define(screenProto, 'mozUnlockOrientation', () => allow(null));
    defineGetter(screenProto, 'mozOrientation', () => TURNS[shown]);
    deviceHooks.set('turn', turnPicture);
    win.addEventListener('rhea-lock-orientation', ({ detail }) => {
      const front = win.Service && win.Service.query('getTopMostWindow');
      if (front && front.manifestURL === detail.manifestURL) {
        allow(detail.orientation);
      }
    });
    for (const degrees of [90, 180, 270]) { // left by an Anser that crashed
      IOUtils.remove(`${RUN}/screen/rotate-${degrees}`);
    }
  }

  const askPhone = what => ownSystem.then(own => own ?
    IOUtils.writeUTF8(RUN + '/power/' + what, '') :
    call('quit', { restart: what === 'reboot' }));
  win.navigator.mozPower.powerOff = () => askPhone('off');
  win.navigator.mozPower.reboot = () => askPhone('reboot');

  // ---- Brightness ----------------------------------------------------------

  // A window cannot dim the computer's screen, so a veil stands in for it.
  // When the screen is off the veil is black, and a tap or a key wakes it.
  let brightness = 1;
  let screenOn = true;
  const veil = win.document.createElement('div');
  veil.id = 'rhea-dimmer';
  veil.style.cssText = 'position: fixed; inset: 0; z-index: 2147483647;' +
    'background: #000; opacity: 0; pointer-events: none;';
  const drawVeil = () => {
    if (!veil.parentNode && win.document.body) {
      win.document.body.appendChild(veil);
    }
    const level = !screenOn ? 1 : light ? 0 : (1 - brightness) * 0.7;
    // As the shell of a display server, Rhea has its veil drawn over the other
    // programs, too (rhea_device.js).
    const isMine = win.dispatchEvent(new win.CustomEvent('rhea-veil',
      { cancelable: true, detail: { level } }));
    veil.style.opacity = isMine ? level : 0;
    veil.style.pointerEvents = screenOn ? 'none' : 'auto';
  };
  defineGetter(win.navigator.mozPower, 'screenBrightness', () => brightness,
    value => {
      brightness = Math.min(Math.max(Number(value) || 0, 0), 1);
      drawVeil();
      lit();
    });
  defineGetter(win.navigator.mozPower, 'screenEnabled', () => screenOn,
    value => {
      const changed = screenOn !== !!value;
      screenOn = !!value;
      drawVeil();
      if (light && changed) {
        switchPanel();
        turnPicture();
      }
      allowSleep();
    });

  // Pages ask for "screen", "cpu" or "wifi" to stay awake. The engine asks for
  // more by itself, while a video or a sound is playing.
  const locks = Cc['@mozilla.org/power/powermanagerservice;1']
    .getService(Ci.nsIPowerManagerService);
  const lockListeners = new Set();
  const lockState = topic => {
    const states = (topic === 'screen' ? ['screen', 'video-playing'] : [topic])
      .map(name => locks.getWakeLockState(name));
    return ['locked-foreground', 'locked-background']
      .find(state => states.includes(state)) || 'unlocked';
  };
  // With the screen off and none of them held, the phone may sleep.
  let maySleep = false;
  const allowSleep = () => {
    const may = !screenOn && ['cpu', 'audio-playing'].every(topic =>
      lockState(topic) === 'unlocked');
    if (device('sleep') && may !== maySleep) {
      maySleep = may;
      call('phone', { op: 'sleep.allow', args: { on: may } })
        .catch(e => console.warn('sleep: ' + e.message));
    }
  };
  deviceHooks.set('sleep', () => {
    maySleep = false; // a new service, which does not know anything yet
    allowSleep();
  });
  Object.assign(win.navigator.mozPower, {
    addWakeLockListener: listener => lockListeners.add(listener),
    removeWakeLockListener: listener => lockListeners.delete(listener),
    getWakeLockState: lockState
  });
  locks.addWakeLockListener({
    QueryInterface: ChromeUtils.generateQI(['nsIDOMMozWakeLockListener']),
    callback(topic) {
      const name = topic === 'video-playing' ? 'screen' : topic;
      lockListeners.forEach(listener =>
        (listener.callback || listener).call(listener, name, lockState(name)));
      allowSleep();
    }
  });

  for (const type of ['touchstart', 'mousedown', 'keydown']) {
    win.addEventListener(type, event => {
      // A phone's glass sleeps, and its buttons decide by themselves.
      if (!screenOn && !(light && type === 'keydown')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!light) {
          win.Service.request('turnScreenOn');
        }
      }
    }, { capture: true, passive: false });
  }

  // ---- Storage, which privileged pages do not have ------------------------

  class MemoryStorage {
    constructor(prefName) {
      this._pref = prefName;
      this._data = new Map(prefName ? Object.entries(JSON.parse(
        Services.prefs.getStringPref(prefName, '{}'))) : []);
    }

    _save() {
      if (this._pref) {
        Services.prefs.setStringPref(this._pref,
          JSON.stringify(Object.fromEntries(this._data)));
      }
    }

    get length() {
      return this._data.size;
    }

    key(index) {
      return [...this._data.keys()][index] || null;
    }

    getItem(key) {
      return this._data.has(String(key)) ? this._data.get(String(key)) : null;
    }

    setItem(key, value) {
      this._data.set(String(key), String(value));
      this._save();
    }

    removeItem(key) {
      this._data.delete(String(key));
      this._save();
    }

    clear() {
      this._data.clear();
      this._save();
    }
  }
  define(win, 'sessionStorage', new MemoryStorage(null));
  define(win, 'localStorage', new MemoryStorage('rhea.system.localStorage'));

  // The app list is there before this page opens (see shell.js), so nobody has
  // to wait for the message that says so, and could miss.
  win.sessionStorage.setItem('webapps-registry-ready', 'yes');

  // Once everything runs: what was true already when it started.
  win.addEventListener('DOMContentLoaded', () => {
    const started = new MutationObserver(() => {
      if (doc.body.getAttribute('ready-state') === 'fullyLoaded') {
        started.disconnect();
        chromeEvent({ type: 'headphones-status-changed',
          state: device('headphones') ? 'headphone' : 'off' });
      }
    });
    started.observe(doc.body, { attributes: true });
  });

  // ---- <web-view> with the methods and events of <iframe mozbrowser> ------

  // Event details changed shape. Events not listed here kept theirs.
  const DETAILS = {
    locationchange: detail => detail.url,
    titlechange: detail => detail.title,
    showmodalprompt: promptDetail
  };

  // What a page asks through alert(), confirm(), prompt() or when it is left.
  // Gaia puts its answer in `returnValue` and then calls unblock() without
  // arguments; the engine wants the answer as an object, or the page hangs.
  function promptDetail(asked) {
    const TYPES = { alertCheck: 'alert', confirmCheck: 'confirm',
      confirmEx: 'confirm', promptPassword: 'prompt' };
    const kind = asked.promptType;
    return {
      promptType: TYPES[kind] || kind,
      title: asked.title,
      message: asked.text || '',
      initialValue: asked.value || '',
      returnValue: undefined,
      unblock() {
        const answer = this.returnValue;
        const agreed = answer !== undefined && answer !== null &&
          answer !== false;
        asked.unblock(kind === 'confirmEx' ?
          { buttonNumClicked: agreed ? 0 : 1, checked: false } :
          kind === 'alert' || kind === 'alertCheck' ? { ok: true } :
          { ok: agreed, value: agreed ? String(answer) : null,
            pass: agreed ? String(answer) : null });
      }
    };
  }

  // A website that wants a name and password (HTTP sign-in).
  function signInDetail(asked) {
    return {
      host: asked.authOrigin || '',
      realm: asked.text || '',
      isProxy: false,
      authenticate: (user, pass) => asked.unblock({ ok: true, user, pass }),
      cancel: () => asked.unblock({ ok: false })
    };
  }
  const FRAME_EVENTS = ['caretstatechanged', 'close', 'contextmenu', 'documentfirstpaint', 'error',
    'firstpicture',
    'iconchange', 'loadend', 'loadstart', 'locationchange', 'manifestchange',
    'metachange', 'opensearch', 'resize', 'scroll', 'scrollareachanged',
    'securitychange', 'showmodalprompt', 'titlechange'];

  function sendFrameEvent(frame, name, detail) {
    const event = new CustomEvent('mozbrowser' + name, {
      bubbles: true, cancelable: true, detail
    });
    frame.dispatchEvent(event);
    return event;
  }

  function onFrameEvent(e) {
    if (!(e instanceof CustomEvent) || e.target !== this) {
      return;
    }
    // Names like "error" and "scroll" mean something else further up.
    e.stopPropagation();
    // Every frame starts on about:blank, and ends there when its process dies.
    // The old one did not mention it, and Gaia would take that for the app's own
    // address: Home came back empty after it had been closed for its memory.
    if (e.type === 'locationchange') {
      if (e.detail.url === 'about:blank') {
        return;
      }
      this._rheaLocated = true;
    } else if (e.type === 'loadend' && !this._rheaLocated) {
      return;
    }
    if (e.type === 'showmodalprompt') {
      const kind = e.detail.promptType;
      if (kind === 'promptUserAndPass') {
        sendFrameEvent(this, 'usernameandpasswordrequired',
          signInDetail(e.detail));
        return;
      }
      if (kind === 'select') {
        e.detail.unblock({ ok: false });
        return;
      }
    }
    const convert = DETAILS[e.type];
    const old = sendFrameEvent(this, e.type,
      convert ? convert(e.detail) : e.detail);
    if (old.defaultPrevented) {
      e.preventDefault();
    }
  }

  // An app that is left behind is made inactive when its way out begins, and
  // the engine would drop its picture at once: it went blank in full view, and
  // when it came back it was a white window until it had drawn itself anew. Home
  // and the apps used last keep their picture. It costs no work while they are in
  // the background; an app that is closed for lack of memory takes it along.
  const KEEP_PICTURES = 4;
  const pictures = [];  // frames in the background, the last one first

  function forget(frame) {
    const at = pictures.indexOf(frame);
    if (at >= 0) {
      pictures.splice(at, 1);
    }
  }

  function activate(frame, active) {
    const browser = frame.browser;
    if (!browser || !browser.preserveLayers) {
      frame.active = active;
      return;
    }
    if (active) {
      forget(frame);
      browser.preserveLayers(false);
      frame.active = true;
      browser.renderLayers = true;
    } else if (frame.active) {
      browser.preserveLayers(true);
      // Hidden by a style, it would lose its picture too (window.css).
      frame.setAttribute('keeps-picture', '');
      // But only a page whose frame is hidden is told so (nsDocShell::
      // ActivenessMaybeChanged): one that thinks it is seen keeps its camera
      // on. So it is hidden for this moment, in which nothing is drawn.
      const hide = value => {
        frame.style.visibility = value;
        return win.getComputedStyle(frame).visibility; // takes effect now
      };
      hide('hidden');
      frame.active = false;
      hide('');
      if (frame.getAttribute('mozapptype') === 'homescreen') {
        return;
      }
      pictures.unshift(frame);
      for (const old of pictures.splice(KEEP_PICTURES)) {
        old.removeAttribute('keeps-picture');
        if (old.browser && old.isConnected) {
          old.browser.preserveLayers(false);
          old.browser.renderLayers = false;
        }
      }
    }
  }

  const FRAME_METHODS = {
    setVisible(visible) {
      if (this.active !== visible) {
        activate(this, visible);
        this._rheaVisible = visible;
        sendFrameEvent(this, 'visibilitychange', { visible });
      }
    },
    getVisible() {
      return request(Promise.resolve(this._rheaVisible !== false));
    },
    setActive(active) {
      activate(this, active);
    },
    getActive() {
      return this.active;
    },
    // The page has painted by the second frame after a change.
    addNextPaintListener(callback) {
      const listeners = this._rheaPaint || (this._rheaPaint = new Map());
      listeners.set(callback, win.requestAnimationFrame(() => {
        listeners.set(callback, win.requestAnimationFrame(() => {
          listeners.delete(callback);
          callback();
        }));
      }));
    },
    removeNextPaintListener(callback) {
      const listeners = this._rheaPaint;
      if (listeners && listeners.has(callback)) {
        win.cancelAnimationFrame(listeners.get(callback));
        listeners.delete(callback);
      }
    },
    getCanGoBack() {
      return request(Promise.resolve(this.canGoBack));
    },
    getCanGoForward() {
      return request(Promise.resolve(this.canGoForward));
    },
    purgeHistory() {
      return request(Promise.resolve());
    },
    zoom(level) {
      this.fullZoom = level;
    },
    setInputMethodActive() {
      return request(Promise.resolve());
    },
    setNFCFocus() {},
    sendMouseEvent() {},
    sendTouchEvent() {}
  };

  // Rhea sees a finger on an app as well as the app does. If it was meant for
  // Rhea after all, the app loses it: the page gets a "touchcancel". Older
  // engines cannot do that, see edge_swipe_detector.js.
  if (win.synthesizeTouchEvent) {
    FRAME_METHODS.cancelTouch = function({ identifier, clientX, clientY }) {
      const { left, top } = this.getBoundingClientRect();
      const page = this.browser && this.browser.browsingContext;
      const touch = { identifier, offsetX: Math.round(clientX - left),
        offsetY: Math.round(clientY - top) };
      for (const part of page ? page.getAllBrowsingContextsInSubtree() : []) {
        const global = part.currentWindowGlobal;
        if (global && global.isProcessRoot) { // others share its touches
          global.getActor('AnserPage').sendAsyncMessage('cancel-touch', touch);
        }
      }
    };
  }

  function adoptFrame(frame) {
    for (const name of Object.keys(FRAME_METHODS)) {
      define(frame, name, FRAME_METHODS[name]);
    }
    for (const type of FRAME_EVENTS) {
      frame.addEventListener(type, onFrameEvent);
    }
    return frame;
  }

  /** Makes a frame that is always in a process of its own. */
  function createFrame(options) {
    const frame = document.createElement('web-view');
    frame.setAttribute('remote', 'true');
    // Gaia paints what is behind its frames itself.
    frame.setAttribute('transparent', 'true');
    if (options && options.isPrivate) {
      frame.setAttribute('privatebrowsing', 'true');
    }
    if (options && options.isInputMethod) {
      frame.setAttribute('ignoreuserfocus', 'true');
      frame.setAttribute('mozpasspointerevents', 'true');
    }
    frame.openWindowInfo = (options && options.openWindowInfo) || null;
    return adoptFrame(frame);
  }

  // ---- Text fields gaining and losing focus --------------------------------

  const inputManagement = navigator.mozInputMethod.mgmt;
  messageHooks.set('input-context', ({ context }) =>
    inputManagement.dispatchEvent(new CustomEvent(
      context ? 'inputcontextfocus' : 'inputcontextblur',
      { detail: context || {}, cancelable: true })));
  messageHooks.set('input-request', ({ name }) =>
    inputManagement.dispatchEvent(new CustomEvent(name)));

  // ---- window.open() ----------------------------------------------------

  function openWindow(opener, url, name, features, openWindowInfo) {
    const frame = createFrame({ openWindowInfo });
    const event = sendFrameEvent(opener || document.body, 'openwindow', {
      url: url || 'about:blank',
      name: name || '_blank',
      features: features || '',
      frameElement: frame
    });
    // Whoever takes the window puts its frame in the page.
    return event.defaultPrevented && frame.isConnected ? frame : null;
  }

  const viewOf = browser => browser ? browser.closest('web-view') : null;

  // See "Kinds of windows" in compat.js.
  function kindOfWindow({ openWindowInfo }) {
    const page = openWindowInfo && openWindowInfo.parent &&
      openWindowInfo.parent.currentWindowGlobal;
    const actor = page && page.getExistingActor('RheaBus');
    const kind = actor && actor.rheaWindow;
    if (kind) {
      actor.rheaWindow = '';
    }
    return kind;
  }

  const windowProvider = {
    openURI(url, info) {
      return this.createContentWindow(url, info);
    },
    createContentWindow(url, info) {
      const parent = info && info.parent;
      const opener = parent ? parent.top.embedderElement : null;
      return openWindow(viewOf(opener), url, '', '', info);
    },
    openURIInFrame(url, params, where, flags, name) {
      return this.createContentWindowInFrame(url, params, where, flags, name);
    },
    createContentWindowInFrame(url, params, where, flags, name) {
      return openWindow(viewOf(params.openerBrowser), url, name,
        params.features || kindOfWindow(params), params.openWindowInfo);
    },
    canClose: () => true
  };

  // ---- Notifications -----------------------------------------------------

  // These travel under a name of their own, in both directions.
  const notificationEvent = detail => win.dispatchEvent(
    new CustomEvent('mozChromeNotificationEvent', { detail }));

  const notifications = {
    showNotification(note) {
      const apps = (win.applications || {}).installedApps || {};
      // The system app's own have no address.
      const manifestURL = /^https?:/.test(note.origin) ?
        new URL('/manifest.webapp', note.origin).href : '';
      notificationEvent(Object.assign({}, note, {
        type: 'desktop-notification',
        manifestURL: manifestURL in apps ? manifestURL : '',
        timestamp: note.timestamp || Date.now(),
        mozbehavior: note.mozbehavior || {}
      }));
    },
    closeNotification(id) {
      notificationEvent({ type: 'desktop-notification-close', id });
    }
  };

  let embedder = null;

  define(navigator, 'mozChromeNotifications', {
    mozResendAllNotifications(callback) {
      if (embedder) {
        embedder.systemAlerts.resendAll(callback);
      } else {
        callback(0);
      }
    }
  });

  // ---- What the system app tells the engine --------------------------------

  // Permission questions: the engine asks at the frame that needs the answer.
  const questions = new Map(); // id -> the element that waits
  win.addEventListener('promptpermission', e => {
    const { requestAction, requestId, permissions, origin } = e.detail;
    if (requestAction !== 'prompt') {
      chromeEvent({ type: 'cancel-permission-prompt', id: requestId });
      return;
    }
    questions.set(requestId, e.target);
    const options = {};
    for (const [name, { options: list }] of Object.entries(permissions)) {
      options[name] = list || [];
    }
    chromeEvent({
      type: 'permission-prompt', id: requestId, origin, permissions: options,
      isApp: false
    });
  });

  win.addEventListener('mozContentNotificationEvent', e => {
    const { type, id } = e.detail || {};
    if (!embedder || !id) {
      return;
    }
    switch (type) {
      case 'desktop-notification-show':
        embedder.systemAlerts.show({ id });
        break;
      case 'desktop-notification-click':
        embedder.systemAlerts.click({ id });
        break;
      case 'desktop-notification-close':
        embedder.systemAlerts.close(id);
        break;
    }
  });

  win.addEventListener('mozContentEvent', e => {
    const detail = e.detail || {};
    switch (detail.type) {
      case 'permission-allow':
      case 'permission-deny': {
        const waiting = questions.get(detail.id);
        questions.delete(detail.id);
        if (waiting) {
          waiting.dispatchEvent(new CustomEvent(detail.id, { detail: {
            granted: detail.type === 'permission-allow',
            remember: !!detail.remember, choices: detail.choices || {}
          } }));
        }
        break;
      }
      case 'activity-choice':
        call('activity.chosen', { id: detail.id, value: detail.value });
        break;
      case 'take-screenshot':
        if (embedder) {
          embedder.takeScreenshot().then(file =>
            chromeEvent({ type: 'take-screenshot-success', file }));
        }
        break;
      case 'restart':
        call('quit', { restart: true });
        break;
      case 'copypaste-do-command': {
        const command = SELECTION_COMMANDS[detail.cmd];
        if (command && win.docShell.isCommandEnabled(command)) {
          win.docShell.doCommand(command);
        }
        break;
      }
    }
  });

  // ---- Text that is selected in the system app itself, as in the search -----

  // The engine draws the handles, app_text_selection_dialog.js has the menu.
  // Apps tell about theirs by AnserPageChild, in the engine.
  const SELECTION_COMMANDS = {
    selectall: 'cmd_selectAll', cut: 'cmd_cut', copy: 'cmd_copy',
    paste: 'cmd_paste'
  };

  win.addEventListener('mozcaretstatechanged', e => {
    const can = name => win.docShell.isCommandEnabled(SELECTION_COMMANDS[name]);
    chromeEvent({ type: 'caretstatechanged', detail: {
      rect: e.boundingClientRect || new win.DOMRect(),
      zoomFactor: 1,
      commands: {
        canSelectAll: can('selectall'), canCut: can('cut'),
        canCopy: can('copy'), canPaste: can('paste')
      },
      reason: e.reason,
      collapsed: e.collapsed,
      caretVisible: e.caretVisible,
      selectionVisible: e.selectionVisible,
      selectionEditable: e.selectionEditable,
      selectedTextContent: e.selectedTextContent
    } });
  }, { mozSystemGroup: true });

  // ---- A phone's buttons, and the keys that stand in for them -------------

  const BUTTONS = {
    PowerOff: 'sleep', AudioVolumeUp: 'volume-up', AudioVolumeDown: 'volume-down',
    Home: 'home', End: 'sleep',
    PageUp: 'volume-up', PageDown: 'volume-down'
  };

  // Buttons that are down. The phone's screen program repeats a held key as new
  // presses (without `repeat`), and a second press cancels every long press.
  const held = new Set();

  function onKey(e) {
    const button = BUTTONS[e.key];
    if (!button) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const press = e.type === 'keydown';
    const again = press && held.has(button);
    held[press ? 'add' : 'delete'](button);
    if (!again) {
      win.dispatchEvent(new CustomEvent('softwareButtonEvent', {
        detail: {
          type: button + '-button-' +
            (press ? 'press' : 'release')
        }
      }));
    }
  }

  // web-embedder.sys.mjs is a module, so it is there once parsing is done.
  document.addEventListener('DOMContentLoaded', () => {
    const start = () => {
      embedder.addSystemEventListener('keydown', onKey, true);
      embedder.addSystemEventListener('keyup', onKey, true);
    };
    embedder = new win.WebEmbedder({
      windowProvider,
      notifications,
      processSelector: {
        provideProcess(type, processes) {
          return processes.findIndex(p => p.tabCount === 0); // -1: a new one
        },
        suggestServiceWorkerProcess: () => 0
      }
    });
    define(win, 'embedder', embedder);
    embedder.addEventListener('runtime-ready', start, { once: true });
  }, { once: true });

  // Real idle time, for the screen timeout.
  const idle = new Map();
  define(navigator, 'addIdleObserver', observer => {
    const callback = topic => {
      const fn = topic === 'idle' ? observer.onidle : observer.onactive;
      if (fn) {
        fn.call(observer);
      }
    };
    idle.set(observer, callback);
    if (embedder) {
      embedder.userIdle.addObserver(callback, observer.time);
    }
  });
  define(navigator, 'removeIdleObserver', observer => {
    if (embedder && idle.has(observer)) {
      embedder.userIdle.removeObserver(idle.get(observer), observer.time);
    }
    idle.delete(observer);
  });

  defineGetter(win, 'RheaFrames', () => ({ create: createFrame }));
})(window);
