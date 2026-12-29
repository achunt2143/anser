/* Rhea compatibility layer.
 *
 * Runs before any other script in every Rhea page. Gaia's apps were written
 * for Gecko 48 and use device APIs, DOM features and JavaScript extensions
 * that Gecko has since removed. This file puts back the parts the apps rely
 * on, so the apps themselves can stay close to their original source.
 *
 * Shared state and anything that crosses between apps goes through the
 * engine's RheaBus actor (b2g/components/RheaBus.sys.mjs in gecko-b2g).
 */
(function(win) {
  'use strict';

  if (win.__rheaCompat) {
    return;
  }

  const doc = win.document;
  const nav = win.navigator;
  const isSystem = win.location.protocol === 'chrome:';

  // Apps are given their connection. The system app, which is privileged,
  // asks for it.
  if (isSystem && !win.__rheaBus) {
    win.windowGlobalChild.getActor('RheaBus').expose();
  }
  const bus = win.__rheaBus;
  delete win.__rheaBus;

  // The first call also tells the parent which page this is.
  const ready = bus ?
    bus.call('hello', { path: win.location.pathname }) :
    Promise.reject(new Error('This page has no connection to the engine'));
  ready.catch(e => console.error(`Rhea: ${e.message}: ${win.location}`));

  const call = (op, args) => ready.then(() => bus.call(op, args || {}));

  function define(target, name, value) {
    Object.defineProperty(target, name, {
      value, writable: true, configurable: true, enumerable: true
    });
  }

  function defineMissing(target, name, value) {
    if (!(name in target)) {
      define(target, name, value);
    }
  }

  function defineGetter(target, name, get, set) {
    Object.defineProperty(target, name, {
      get, set, configurable: true, enumerable: true
    });
  }

  /** Adds `on<type>` handler properties to an EventTarget subclass. */
  function handlers(proto, ...types) {
    for (const type of types) {
      const key = Symbol('on' + type);
      Object.defineProperty(proto, 'on' + type, {
        configurable: true,
        enumerable: true,
        get() {
          return this[key] ? this[key].fn : null;
        },
        set(fn) {
          if (this[key]) {
            this.removeEventListener(type, this[key].listener);
            this[key] = null;
          }
          if (typeof fn === 'function') {
            const listener = e => fn.call(this, e);
            this[key] = { fn, listener };
            this.addEventListener(type, listener);
          }
        }
      });
    }
  }

  function fire(target, type, props) {
    const event = new Event(type);
    for (const key of Object.keys(props || {})) {
      Object.defineProperty(event, key, { value: props[key] });
    }
    target.dispatchEvent(event);
    return event;
  }

  // ---- DOMRequest ------------------------------------------------------

  function toDOMError(e) {
    const text = String(e && (e.message || e.name) || e || 'UnknownError');
    const name = /^[A-Za-z_]+(?=:|$)/.exec(text);
    // Some errors tell more, like how many attempts a PIN has left.
    return { ...(typeof e === 'object' ? e : null),
      name: name ? name[0] : 'UnknownError', message: text };
  }

  class DOMRequest extends EventTarget {
    constructor(promise) {
      super();
      this.readyState = 'pending';
      this.result = undefined;
      this.error = null;
      this._follow(promise);
    }

    _follow(promise) {
      this._settled = Promise.resolve(promise).then(result => {
        this.readyState = 'done';
        this.result = result;
        fire(this, 'success');
        return result;
      }, e => {
        this.readyState = 'done';
        this.error = toDOMError(e);
        fire(this, 'error');
        throw this.error;
      });
      this._settled.catch(() => {});
    }

    then(onOk, onFail) {
      return this._settled.then(onOk, onFail);
    }

    catch(onFail) {
      return this._settled.catch(onFail);
    }
  }
  handlers(DOMRequest.prototype, 'success', 'error');

  /** Walks a list one item per `success` event. */
  class DOMCursor extends DOMRequest {
    constructor(promise) {
      super(Promise.resolve(promise).then(list => {
        this._items = Array.from(list);
        return this._step();
      }));
      this.done = false;
    }

    _step() {
      this.done = !this._items.length;
      return this.done ? undefined : this._items.shift();
    }

    continue() {
      this.readyState = 'pending';
      this._follow(Promise.resolve().then(() => this._step()));
    }

    next() {
      this.continue();
    }
  }

  const request = promise => new DOMRequest(promise);
  const refuse = name => request(Promise.reject(new Error(name)));

  win.DOMRequest = DOMRequest;
  win.DOMCursor = DOMCursor;

  // ---- Values that JSON cannot hold ------------------------------------
  // Blobs are stored as data: URLs, which is also how Gecko's settings
  // database treated data: URLs in the default settings.

  function blobToURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  function urlToBlob(url) {
    const comma = url.indexOf(',');
    const head = url.slice(5, comma);
    const body = url.slice(comma + 1);
    const type = head.replace(/;base64$/, '');
    if (type === head) {
      return new Blob([decodeURIComponent(body)], { type });
    }
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type });
  }

  const isPlain = v => v !== null && typeof v === 'object' &&
    (Array.isArray(v) || Object.prototype.toString.call(v) ===
      '[object Object]');

  async function encode(value) {
    if (value instanceof Blob) {
      return blobToURL(value);
    }
    if (value instanceof Date) {
      return value.toISOString();
    }
    if (Array.isArray(value)) {
      return Promise.all(value.map(encode));
    }
    if (isPlain(value)) {
      const out = {};
      for (const key of Object.keys(value)) {
        if (typeof value[key] !== 'function') {
          out[key] = await encode(value[key]);
        }
      }
      return out;
    }
    return typeof value === 'function' ? undefined : value;
  }

  function decode(value) {
    if (typeof value === 'string') {
      return /^data:[^,]*,/.test(value) ? urlToBlob(value) : value;
    }
    if (Array.isArray(value)) {
      return value.map(decode);
    }
    if (isPlain(value)) {
      const out = {};
      for (const key of Object.keys(value)) {
        out[key] = decode(value[key]);
      }
      return out;
    }
    return value;
  }

  // ---- Settings --------------------------------------------------------

  const settingObservers = new Map();

  class SettingsLock extends EventTarget {
    constructor() {
      super();
      this.closed = false;
      const done = () => {
        this.closed = true;
        fire(this, 'settingstransactionsuccess');
      };
      setTimeout(() => ready.then(done, done), 0);
    }

    get(name) {
      return request(call('settings.get', { name }).then(decode));
    }

    set(values) {
      return request(encode(values).then(plain =>
        call('settings.set', { values: plain })));
    }

    clear() {
      return request(call('settings.clear'));
    }
  }
  handlers(SettingsLock.prototype,
    'settingstransactionsuccess', 'settingstransactionfailure');

  class SettingsManager extends EventTarget {
    createLock() {
      return new SettingsLock();
    }

    addObserver(name, callback) {
      if (!settingObservers.has(name)) {
        settingObservers.set(name, []);
      }
      settingObservers.get(name).push(callback);
    }

    removeObserver(name, callback) {
      const list = settingObservers.get(name) || [];
      const index = list.indexOf(callback);
      if (index !== -1) {
        list.splice(index, 1);
      }
    }
  }
  handlers(SettingsManager.prototype, 'settingchange');

  const settings = new SettingsManager();

  function onSettingsChange(values) {
    for (const settingName of Object.keys(values)) {
      const settingValue = decode(values[settingName]);
      const detail = { settingName, settingValue };
      for (const callback of (settingObservers.get(settingName) || []).slice()) {
        try {
          if (typeof callback === 'function') {
            callback.call(settings, detail);
          } else {
            callback.handleEvent(detail);
          }
        } catch (e) {
          console.error(e);
        }
      }
      fire(settings, 'settingchange', detail);
      if (settingName === 'locale.hour12') {
        hour12 = !!settingValue;
        win.dispatchEvent(new Event('moztimechange'));
      }
    }
  }

  // ---- Inter-app message ports -----------------------------------------

  const ports = new Map();

  class MessagePort extends EventTarget {
    constructor(id) {
      super();
      this._id = id;
      this._queue = [];
      this._started = false;
      ports.set(id, this);
    }

    postMessage(data) {
      encode(data).then(plain =>
        call('port.post', { port: this._id, data: plain }));
    }

    start() {
      this._started = true;
      for (const data of this._queue.splice(0)) {
        fire(this, 'message', { data });
      }
    }

    close() {
      ports.delete(this._id);
      call('port.close', { port: this._id });
    }

    _receive(data) {
      this._queue.push(decode(data));
      if (this._started) {
        this.start();
      }
    }
  }
  handlers(MessagePort.prototype, 'message', 'close');
  const messageSetter =
    Object.getOwnPropertyDescriptor(MessagePort.prototype, 'onmessage');
  Object.defineProperty(MessagePort.prototype, 'onmessage', {
    configurable: true,
    get: messageSetter.get,
    set(fn) {
      messageSetter.set.call(this, fn);
      this.start(); // assigning onmessage starts a port, as in the original
    }
  });

  // ---- Apps ------------------------------------------------------------

  const appObjects = new Map();

  class App extends EventTarget {
    constructor(entry) {
      super();
      this._name = entry.name;
      this.manifest = entry.manifest;
      this.updateManifest = null;
      this.manifestURL = entry.manifestURL;
      this.origin = entry.origin;
      this.installOrigin = entry.origin;
      this.installTime = entry.installTime || 0;
      this.updateTime = entry.installTime || 0;
      this.lastUpdateCheck = 0;
      this.installState = 'installed';
      this.removable = false;
      this.enabled = true;
      this.role = entry.manifest.role || '';
      this.receipts = [];
      this.progress = NaN;
      this.downloadAvailable = false;
      this.downloading = false;
      this.downloadSize = 0;
      this.downloadError = null;
      this.readyToApplyDownload = false;
    }

    launch(entryPoint) {
      return request(call('launch', {
        manifestURL: this.manifestURL, entryPoint: entryPoint || ''
      }));
    }

    connect(keyword) {
      return call('connect', { keyword }).then(ids =>
        ids.map(id => new MessagePort(id)));
    }

    getConnections() {
      return Promise.resolve([]);
    }

    getLocalizedValue(property, locale, entryPoint) {
      const source = entryPoint ?
        (this.manifest.entry_points || {})[entryPoint] : this.manifest;
      const localized = ((source || {}).locales || {})[locale] || {};
      const value = localized[property] || (source || {})[property];
      return value ? Promise.resolve(value) :
        Promise.reject(new Error('Property not found'));
    }

    checkForUpdate() {
      return refuse('NOT_UPDATABLE');
    }

    clearBrowserData() {
      return request(Promise.resolve());
    }

    download() {}
    cancelDownload() {}
  }
  handlers(App.prototype, 'progress', 'downloadsuccess', 'downloaderror',
    'downloadavailable', 'downloadapplied');

  function allApps() {
    return (bus ? bus.apps() : []).map(entry => {
      let app = appObjects.get(entry.manifestURL);
      if (!app) {
        app = new App(entry);
        appObjects.set(entry.manifestURL, app);
      }
      return app;
    });
  }

  const whenApps = pick => request(ready.then(() => pick(allApps())));

  function isSelf(app) {
    return isSystem ? app._name === 'system' :
      app.origin === win.location.origin;
  }

  class AppsManager extends EventTarget {
    getAll() {
      return whenApps(apps => apps);
    }

    getNotInstalled() {
      return whenApps(() => []);
    }

    getIcon(app, size, entryPoint) {
      const source = entryPoint ?
        app.manifest.entry_points[entryPoint] : app.manifest;
      const icons = source.icons || app.manifest.icons || {};
      const sizes = Object.keys(icons).map(Number).sort((a, b) => a - b);
      const best = sizes.find(s => s >= size) || sizes[sizes.length - 1];
      if (!best) {
        return Promise.reject({ name: 'NO_ICON' });
      }
      if (icons[best].startsWith('data:image/')) {
        // A request may not ask for one of these. It is all here already.
        const [head, body] = icons[best].split(',');
        const type = head.slice(5).split(';')[0];
        return Promise.resolve(new Blob(
          [Uint8Array.from(atob(body), c => c.charCodeAt(0))], { type }));
      }
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest({ mozSystem: true, mozAnon: true });
        xhr.open('GET', new URL(icons[best], app.origin).href);
        xhr.responseType = 'blob';
        xhr.onload = () => resolve(xhr.response);
        xhr.onerror = () => reject({ name: 'NETWORK_ERROR' });
        xhr.send();
      });
    }

    setEnabled() {}

    applyDownload() {
      return refuse('NOT_UPDATABLE');
    }

    uninstall() {
      return refuse('NOT_REMOVABLE');
    }

    extensionEnabled() {
      return Promise.resolve(false);
    }
  }
  handlers(AppsManager.prototype,
    'install', 'uninstall', 'update', 'enabledstatechange');

  define(nav, 'mozApps', {
    mgmt: new AppsManager(),
    getSelf: () => whenApps(apps => apps.find(isSelf) || null),
    getInstalled: () => whenApps(apps => apps.filter(isSelf)),
    checkInstalled: url =>
      whenApps(apps => apps.find(app => app.manifestURL === url) || null),
    install: () => refuse('NOT_SUPPORTED'),
    installPackage: () => refuse('NOT_SUPPORTED'),
    getAdditionalLanguages: () => Promise.resolve({}),
    getLocalizationResource: () =>
      Promise.reject(new Error('No additional languages'))
  });

  define(nav, 'mozSettings', settings);

  // ---- System messages and activities ----------------------------------

  const messageHandlers = new Map();
  const waitingMessages = new Map();

  class ActivityRequest {
    constructor(message) {
      this.source = {
        name: message.payload.name,
        data: message.payload.data || {}
      };
      this._id = message.id;
    }

    postResult(value) {
      sendActivityResult(this._id, true, value);
    }

    postError(error) {
      sendActivityResult(this._id, false, error);
    }
  }

  // Activity results may hold Blobs, which the engine can pass along as they
  // are. Only values it cannot clone are dropped.
  function sendActivityResult(id, success, value) {
    call('activity.result', { id, success, value }).catch(() =>
      encode(value).then(plain =>
        call('activity.result', { id, success, value: decode(plain) })));
  }

  function deliverMessage(name, raw) {
    let message = raw;
    if (name === 'activity') {
      message = new ActivityRequest(raw);
    } else if (name === 'connection') {
      message = {
        keyword: raw.keyword, from: raw.from, port: new MessagePort(raw.port)
      };
    }
    const handler = messageHandlers.get(name);
    if (handler) {
      handler(message);
    } else {
      if (!waitingMessages.has(name)) {
        waitingMessages.set(name, []);
      }
      waitingMessages.get(name).push(message);
    }
  }

  define(nav, 'mozSetMessageHandler', (name, handler) => {
    if (!handler) {
      messageHandlers.delete(name);
      return;
    }
    messageHandlers.set(name, handler);
    call('message.listen', { name });
    const waiting = waitingMessages.get(name) || [];
    waitingMessages.delete(name);
    waiting.forEach(message => Promise.resolve().then(() => handler(message)));
  });

  define(nav, 'mozHasPendingMessage', name => {
    if ((waitingMessages.get(name) || []).length) {
      return true;
    }
    const self = allApps().find(isSelf);
    const pending = bus && self ? bus.pending()[self.manifestURL] : null;
    return !!pending && pending.includes(name);
  });

  win.MozActivity = class MozActivity extends DOMRequest {
    constructor(options) {
      super(call('activity.start', {
        name: options.name, data: options.data || null
      }));
    }
  };

  // ---- The keyboard app's side of text input ----------------------------

  const messageHooks = new Map(); // message type -> function
  // System messages that bring more than words: name -> function(detail).
  const incoming = new Map();

  const KEY_NAMES = {
    8: 'Backspace', 9: 'Tab', 13: 'Enter', 27: 'Escape', 37: 'ArrowLeft',
    38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 46: 'Delete'
  };

  class InputContext extends EventTarget {
    constructor(context) {
      super();
      Object.assign(this, context);
      this.text = context.value || '';
      this.selectionStart = context.selectionStart || 0;
      this.selectionEnd = context.selectionEnd || 0;
      this.lang = context.lang || '';
    }

    get textBeforeCursor() {
      return this.text.slice(Math.max(0, this.selectionStart - 100),
        this.selectionStart);
    }

    get textAfterCursor() {
      return this.text.slice(this.selectionEnd, this.selectionEnd + 100);
    }

    _edit(method, ...args) {
      return call('input.edit', { method, args }).then(async values => {
        await this._refresh();
        return values.length ? values[0] : true;
      });
    }

    async _refresh() {
      const [text] = await call('input.edit',
        { method: 'getText', args: [0, 100000] });
      const [start, end] = await call('input.edit',
        { method: 'getSelectionRange', args: [] });
      const moved = start !== this.selectionStart || end !== this.selectionEnd;
      const changed = text !== this.text;
      Object.assign(this, { text, selectionStart: start, selectionEnd: end });
      const detail = {
        ownAction: true, text, beforeString: this.textBeforeCursor,
        afterString: this.textAfterCursor, selectionStart: start,
        selectionEnd: end
      };
      if (changed) {
        this.dispatchEvent(new CustomEvent('surroundingtextchange', { detail }));
      }
      if (moved) {
        this.dispatchEvent(new CustomEvent('selectionchange', { detail }));
      }
    }

    sendKey(keyCode, charCode) {
      const key = typeof keyCode === 'object' ? keyCode.key :
        charCode ? String.fromCharCode(charCode) : KEY_NAMES[keyCode];
      return key ? this._edit('sendKey', key) :
        Promise.reject(new Error('Unknown key'));
    }

    keydown(dict) {
      return this._edit('keydown', dict.key);
    }

    keyup(dict) {
      return this._edit('keyup', dict.key);
    }

    setComposition(text, cursor) {
      return this._edit('setComposition', text, cursor || text.length, 0);
    }

    endComposition(text) {
      return this._edit('endComposition', text || '');
    }

    replaceSurroundingText(text, offset, length) {
      return this._edit('replaceSurroundingText', text, offset || 0,
        length || 0);
    }

    deleteSurroundingText(offset, length) {
      return this.replaceSurroundingText('', offset, length);
    }

    getText(offset, length) {
      return Promise.resolve(this.text.substr(offset || 0, length));
    }
  }
  handlers(InputContext.prototype, 'selectionchange', 'surroundingtextchange');

  class InputMethod extends EventTarget {
    constructor() {
      super();
      this.inputcontext = null;
      const ask = name => () => { call('input.request', { name }); };
      this.mgmt = Object.assign(new EventTarget(), {
        next: ask('nextrequest'),
        showAll: ask('showallrequest'),
        hide: () => this.removeFocus(),
        supportsSwitching: () => false,
        setSupportsSwitchingTypes() {}
      });
    }

    _setContext(context) {
      this.inputcontext = context ? new InputContext(context) : null;
      fire(this, 'inputcontextchange');
    }

    _send(method, ...args) {
      call('input.edit', { method, args }).catch(() => {});
    }

    removeFocus() { this._send('removeFocus'); }
    setValue(value) { this._send('setValue', String(value)); }
    setSelectedOption(index) { this._send('setSelectedOption', index); }
    setSelectedOptions(list) { this._send('setSelectedOptions', list); }
    addInput() { return Promise.resolve(); }
    removeInput() { return Promise.resolve(); }
  }
  handlers(InputMethod.prototype, 'inputcontextchange');

  const self = allApps().find(isSelf);
  if (isSystem || (self && self.manifest.role === 'input')) {
    const inputMethod = new InputMethod();
    define(nav, 'mozInputMethod', inputMethod);
    messageHooks.set('input-context', ({ context }) =>
      inputMethod._setContext(context));
  }

  // Pages in frames could tell their frame which size they need.
  if (!isSystem && win.top === win) {
    define(win, 'resizeTo', (width, height) => {
      call('frame.resize', { width, height });
    });
  }

  // ---- Messages pushed from the engine ---------------------------------

  if (bus) {
    bus.listen(message => {
      switch (message.type) {
        case 'settings-change':
          onSettingsChange(message.values);
          break;
        case 'system-message':
          deliverMessage(message.name, (incoming.get(message.name) ||
            (detail => detail))(message.message));
          break;
        case 'port': {
          const port = ports.get(message.port);
          if (port && message.close) {
            ports.delete(message.port);
            fire(port, 'close');
          } else if (port) {
            port._receive(message.data);
          }
          break;
        }
        case 'apps-change': {
          // Apps of another system on this device came or went (Pyxis).
          const { mgmt } = nav.mozApps;
          for (const url of message.gone) {
            const application = appObjects.get(url);
            appObjects.delete(url);
            if (application) {
              fire(mgmt, 'uninstall', { application });
            }
          }
          for (const application of allApps()) {
            if (message.added.includes(application.manifestURL)) {
              fire(mgmt, 'install', { application });
            }
          }
          break;
        }
        case 'contact-change':
          fire(contacts, 'contactchange', {
            contactID: message.contactID, reason: message.reason
          });
          break;
        case 'download':
          onDownload(message.change, message.download);
          break;
        case 'data-change':
          for (const store of dataStores) {
            if (store.name === message.name && store.owner === message.owner) {
              store.revisionId = message.revisionId;
              fire(store, 'change', {
                id: message.id, operation: message.operation,
                owner: message.owner, revisionId: message.revisionId
              });
            }
          }
          break;
        case 'storage-change':
          for (const storage of storages.values()) {
            if (storage.storageKind === message.kind ||
                storage.storageKind === 'sdcard') {
              fire(storage, 'change', {
                path: message.path, reason: message.reason
              });
            }
          }
          break;
        default:
          (messageHooks.get(message.type) || (() => {}))(message);
          break;
        case 'window-event':
          win.dispatchEvent(new CustomEvent(message.name, {
            detail: message.detail
          }));
          break;
      }
    });
  }

  // ---- Data stores -----------------------------------------------------
  // Unlike settings, a "data:" string here is a string. Blobs are marked.

  async function pack(value) {
    if (value instanceof Blob) {
      return { __rheaBlob: await blobToURL(value) };
    }
    if (value instanceof Date) {
      return { __rheaDate: value.getTime() };
    }
    if (Array.isArray(value)) {
      return Promise.all(value.map(pack));
    }
    if (isPlain(value)) {
      const out = {};
      for (const key of Object.keys(value)) {
        out[key] = await pack(value[key]);
      }
      return out;
    }
    return typeof value === 'function' ? undefined : value;
  }

  function unpack(value) {
    if (Array.isArray(value)) {
      return value.map(unpack);
    }
    if (isPlain(value)) {
      if (value.__rheaBlob) {
        return urlToBlob(value.__rheaBlob);
      }
      if (value.__rheaDate !== undefined) {
        return new Date(value.__rheaDate);
      }
      const out = {};
      for (const key of Object.keys(value)) {
        out[key] = unpack(value[key]);
      }
      return out;
    }
    return value;
  }

  // Keys are numbers or text. Anything else counts as the text it makes, such
  // as the URL objects Gaia files its icons under.
  const storeKey = id =>
    id === undefined || id === null || typeof id === 'number' ? id : String(id);

  const dataStores = [];

  class DataStore extends EventTarget {
    constructor(info) {
      super();
      this.name = info.name;
      this.owner = info.owner;
      this.readOnly = info.readOnly;
      this.revisionId = info.revisionId;
      dataStores.push(this);
    }

    _call(op, args) {
      return call('data.' + op, Object.assign({
        name: this.name, owner: this.owner
      }, args));
    }

    async _write(action, id, value, revision) {
      const result = await this._call('write', {
        action, id: storeKey(id), value: await pack(value), revision
      });
      this.revisionId = result.revisionId;
      return result;
    }

    get(...ids) {
      const many = ids.length > 1 || Array.isArray(ids[0]);
      return this._call('get', { ids: ids.flat().map(storeKey) }).then(values =>
        many ? values.map(unpack) : unpack(values[0]));
    }

    put(value, id, revision) {
      return this._write('put', id, value, revision).then(r => r.id);
    }

    add(value, id, revision) {
      return this._write('add', id, value, revision).then(r => r.id);
    }

    remove(id, revision) {
      return this._write('remove', id, undefined, revision).then(r => r.done);
    }

    clear(revision) {
      return this._write('clear', undefined, undefined, revision)
        .then(() => undefined);
    }

    getLength() {
      return this._call('read').then(({ records }) => records.length);
    }

    // No history is kept: a caller that is behind starts again from nothing.
    sync(revision) {
      const tasks = this._call('read').then(({ records, revisionId }) => {
        const list = [];
        if (revision !== revisionId) {
          list.push({ operation: 'clear', id: null, data: null, revisionId });
          for (const record of records) {
            list.push({
              operation: 'add', id: record.id, data: unpack(record.value),
              revisionId
            });
          }
        }
        return { list, revisionId };
      });
      return {
        store: this,
        next: () => tasks.then(({ list, revisionId }) => list.shift() ||
          { operation: 'done', id: null, data: null, revisionId }),
        close() {}
      };
    }
  }
  handlers(DataStore.prototype, 'change');

  define(nav, 'getDataStores', name =>
    call('data.open', { name }).then(list =>
      list.map(info => new DataStore(info))));

  // ---- Contacts --------------------------------------------------------

  const LIST_FIELDS = ['name', 'honorificPrefix', 'givenName',
    'phoneticGivenName', 'additionalName', 'familyName', 'phoneticFamilyName',
    'honorificSuffix', 'nickname', 'category', 'org', 'jobTitle', 'note',
    'key', 'email', 'tel', 'url', 'adr', 'impp', 'photo'];
  const DATE_FIELDS = ['bday', 'anniversary', 'published', 'updated'];

  win.mozContact = class mozContact {
    constructor(props) {
      this.id = '';
      this.published = null;
      this.updated = null;
      this.init(props || {});
    }

    init(props) {
      for (const field of LIST_FIELDS) {
        const value = props[field];
        this[field] = value === undefined || value === null ? null :
          Array.isArray(value) ? value.slice() : [value];
      }
      for (const field of ['bday', 'anniversary']) {
        this[field] = props[field] ? new Date(props[field]) : null;
      }
      this.sex = props.sex || null;
      this.genderIdentity = props.genderIdentity || null;
    }
  };

  function reviveContact(raw) {
    const contact = new win.mozContact(decode(raw));
    contact.id = raw.id;
    for (const field of DATE_FIELDS) {
      contact[field] = raw[field] ? new Date(raw[field]) : null;
    }
    return contact;
  }

  const digits = value => String(value).replace(/[^\d+*#]/g, '');

  function contactMatches(contact, options) {
    const { filterBy, filterValue, filterOp } = options;
    if (!filterBy || !filterBy.length || filterValue === undefined) {
      return true;
    }
    const wanted = String(filterValue).toLowerCase();
    return filterBy.some(field => {
      if (field === 'id') {
        return contact.id === filterValue;
      }
      return (contact[field] || []).some(entry => {
        const isObject = entry && typeof entry === 'object';
        const text = String(isObject ? entry.value : entry).toLowerCase();
        if (field === 'tel') {
          const have = digits(text);
          const want = digits(wanted);
          if (!want) {
            return false;
          }
          if (filterOp === 'match') {
            const tail = Math.min(have.length, want.length, 7);
            return tail > 2 && have.slice(-tail) === want.slice(-tail);
          }
          return filterOp === 'equals' ? have === want :
            filterOp === 'startsWith' ? have.startsWith(want) :
            have.includes(want);
        }
        return filterOp === 'equals' ? text === wanted :
          filterOp === 'startsWith' ? text.startsWith(wanted) :
          text.includes(wanted);
      });
    });
  }

  async function queryContacts(options) {
    options = options || {};
    let list = (await call('contacts.list')).map(reviveContact)
      .filter(contact => contactMatches(contact, options));
    if (options.sortBy) {
      const other = options.sortBy === 'givenName' ? 'familyName' : 'givenName';
      const key = contact => [options.sortBy, other]
        .map(field => (contact[field] || [''])[0] || '').join(' ')
        .trim().toLowerCase();
      list.sort((a, b) => key(a).localeCompare(key(b)));
      if (options.sortOrder === 'descending') {
        list.reverse();
      }
    }
    if (options.filterLimit) {
      list = list.slice(0, options.filterLimit);
    }
    return list;
  }

  class ContactManager extends EventTarget {
    find(options) {
      return request(queryContacts(options));
    }

    getAll(options) {
      return new DOMCursor(queryContacts(options));
    }

    save(contact) {
      return request(encode(Object.assign({}, contact)).then(plain =>
        call('contacts.save', { contact: plain })).then(saved => {
          contact.id = saved.id;
          contact.published = new Date(saved.published);
          contact.updated = new Date(saved.updated);
        }));
    }

    remove(contact) {
      return request(call('contacts.remove', { id: contact.id || contact }));
    }

    clear() {
      return request(call('contacts.remove', {}));
    }

    getCount() {
      return request(call('contacts.list').then(list => list.length));
    }

    getRevision() {
      return request(call('contacts.list').then(list =>
        list.reduce((last, c) => c.updated > last ? c.updated : last, '')));
    }

    getSimContacts() {
      return request(Promise.resolve([]));
    }
  }
  handlers(ContactManager.prototype, 'contactchange');
  const contacts = new ContactManager();
  define(nav, 'mozContacts', contacts);

  // ---- Alarms ----------------------------------------------------------

  define(nav, 'mozAlarms', {
    add: (date, respectTimezone, data) => request(call('alarm.add', {
      date, respectTimezone, data
    })),
    remove: id => { call('alarm.remove', { id }); },
    getAll: () => request(call('alarm.list'))
  });

  // ---- Device storage --------------------------------------------------

  const storages = new Map();

  // The original gave files their full path as a name.
  const namedFile = ({ name, file }) => new File([file], name, {
    type: file.type, lastModified: file.lastModified
  });

  const EXTENSIONS = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif',
    'video/mp4': 'mp4', 'video/webm': 'webm', 'video/3gpp': '3gp',
    'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/amr': 'amr'
  };

  class DeviceStorage extends EventTarget {
    constructor(kind) {
      super();
      this.storageKind = kind;
      this.storageName = 'sdcard';
      this.default = true;
      this.canBeFormatted = false;
      this.canBeMounted = false;
      this.canBeShared = false;
      this.isRemovable = false;
      this.lowDiskSpace = false;
    }

    _call(op, args) {
      return request(call('storage.' + op,
        Object.assign({ kind: this.storageKind }, args)));
    }

    add(blob) {
      const extension = EXTENSIONS[blob.type] || 'bin';
      return this.addNamed(blob, `${this.storageKind}/${Date.now()}.` +
        extension);
    }

    addNamed(blob, name) {
      return this._call('add', { blob, name });
    }

    appendNamed(blob, name) {
      return this._call('add', { blob, name, append: true });
    }

    get(name) {
      return request(this._call('get', { name }).then(namedFile));
    }

    getEditable(name) {
      return this.get(name);
    }

    delete(name) {
      return this._call('delete', { name });
    }

    enumerate(prefix, options) {
      if (prefix && typeof prefix === 'object') {
        options = prefix;
        prefix = '';
      }
      const since = options && options.since ? options.since.getTime() : 0;
      return new DOMCursor(this._call('list', { prefix: prefix || '' })
        .then(list => list.map(namedFile)
          .filter(file => file.lastModified >= since)));
    }

    enumerateEditable(prefix, options) {
      return this.enumerate(prefix, options);
    }

    freeSpace() {
      return request(this._call('space').then(space => space.free));
    }

    usedSpace() {
      return request(this._call('space').then(space => space.used));
    }

    available() {
      return request(Promise.resolve('available'));
    }

    storageStatus() {
      return request(Promise.resolve('Mounted'));
    }

    format() { return refuse('NotSupportedError'); }
    mount() { return refuse('NotSupportedError'); }
    unmount() { return refuse('NotSupportedError'); }
  }
  handlers(DeviceStorage.prototype, 'change', 'storage-state-change');

  define(nav, 'getDeviceStorage', kind => {
    if (!storages.has(kind)) {
      storages.set(kind, new DeviceStorage(kind));
    }
    return storages.get(kind);
  });
  define(nav, 'getDeviceStorages', kind => [nav.getDeviceStorage(kind)]);
  define(nav, 'getDeviceStorageByNameAndType',
    (name, kind) => nav.getDeviceStorage(kind));

  // ---- Hardware that this device does not have, or that is always there --

  class Quiet extends EventTarget {
    constructor(props) {
      super();
      Object.assign(this, props);
    }
  }

  define(nav, 'mozPower', new Quiet({
    screenEnabled: true,
    screenBrightness: 1,
    keyLightEnabled: false,
    keyLightBrightness: 0,
    cpuSleepAllowed: true,
    addWakeLockListener() {},
    removeWakeLockListener() {},
    getWakeLockState: () => 'unlocked',
    powerOff() { call('quit', {}); },
    reboot() { call('quit', { restart: true }); },
    factoryReset() {}
  }));

  define(nav, 'mozTime', {
    // A date, or seconds since 1970.
    set(time) {
      const ms = typeof time === 'number' ? time * 1000 : time.getTime();
      call('time.set', { ms }).catch(e => console.warn('mozTime: ' + e));
    }
  });

  define(nav, 'mozPermissionSettings', {
    get: () => 'allow',
    set() {},
    isExplicit: () => false,
    remove() {}
  });

  // Downloads, from AnserDownloads.sys.mjs. An engine without it has none.
  class Download extends EventTarget {
    _update({ startTime, ...values }) {
      Object.assign(this, values, { startTime: new Date(startTime) });
    }

    pause() {
      return call('download.do', { what: 'pause', id: this.id })
        .then(() => this);
    }

    resume() {
      return call('download.do', { what: 'resume', id: this.id })
        .then(() => this);
    }
  }
  handlers(Download.prototype, 'statechange');

  const downloads = new Map();

  function toDownload(data) {
    let download = downloads.get(data.id);
    if (!download) {
      downloads.set(data.id, download = new Download());
    }
    download._update(data);
    return download;
  }

  function onDownload(change, data) {
    const isNew = !downloads.has(data.id);
    const download = toDownload(data);
    if (change === 'removed') {
      downloads.delete(data.id);
    }
    if (change === 'added' && isNew) {
      fire(nav.mozDownloadManager, 'downloadstart', { download });
    } else {
      fire(download, 'statechange', { download });
    }
  }

  class DownloadManager extends EventTarget {
    // Only pages that ask for downloads hear of them.
    getDownloads() {
      return call('download.list')
        .then(list => list.map(toDownload), () => []);
    }

    addEventListener(type, ...rest) {
      super.addEventListener(type, ...rest);
      this.getDownloads();
    }

    remove(download) {
      return call('download.do', { what: 'remove', id: download.id })
        .then(() => download);
    }

    clearAllDone() {
      return call('download.do', { what: 'clear' }).catch(() => {});
    }

    adoptDownload() {
      return Promise.reject(new Error('NotSupportedError'));
    }
  }
  handlers(DownloadManager.prototype, 'downloadstart');
  define(nav, 'mozDownloadManager', new DownloadManager());

  // ---- The phone's own parts ---------------------------------------------

  // What the engine's bridge knows of them (RheaDevices.sys.mjs); nothing on a
  // computer. Changes arrive as messages.
  const device = part => bus && bus.device ? bus.device(part) : undefined;
  const deviceHooks = new Map(); // part -> function
  messageHooks.set('device', ({ part, value }) =>
    (deviceHooks.get(part) || (() => {}))(value));
  // What happens there, by the part's name.
  const eventHooks = new Map();
  messageHooks.set('device-event', event =>
    (eventHooks.get(event.event) || (() => {}))(event));
  const phone = (op, args) => call('phone', { op, args: args || {} });

  class AudioChannelManager extends EventTarget {}
  handlers(AudioChannelManager.prototype, 'headphoneschange');
  const channelManager = new AudioChannelManager();
  channelManager.headphones = !!device('headphones');
  channelManager.volumeControlChannel = 'normal';
  deviceHooks.set('headphones', plugged => {
    if (channelManager.headphones !== plugged) {
      channelManager.headphones = plugged;
      fire(channelManager, 'headphoneschange');
    }
  });
  define(nav, 'mozAudioChannelManager', channelManager);

  // Every kind of sound has its own volume, and the phone uses that of the
  // most urgent one that plays. So each page says what it is playing.
  const media = new Set();
  const known = new WeakSet();
  let told = '';
  const tellSounds = () => {
    const channels = [...new Set([...media].map(el =>
      el.mozAudioChannelType || el.getAttribute('mozaudiochannel') ||
      'normal'))].sort();
    if (told !== channels.join()) {
      told = channels.join();
      call('sound.playing', { channels }).catch(() => {});
    }
  };
  const followMedia = el => {
    if (known.has(el)) {
      return;
    }
    known.add(el);
    const update = () => {
      media[el.paused || el.ended || el.muted ? 'delete' : 'add'](el);
      tellSounds();
    };
    for (const type of ['play', 'pause', 'ended', 'emptied', 'volumechange']) {
      el.addEventListener(type, update);
    }
    update();
  };
  const play = win.HTMLMediaElement.prototype.play;
  define(win.HTMLMediaElement.prototype, 'play', function() {
    const result = play.call(this);
    followMedia(this);
    return result;
  });
  win.addEventListener('play', e => {
    if (e.target instanceof win.HTMLMediaElement) {
      followMedia(e.target);
    }
  }, true);

  // Messages: an empty store. Sending needs a modem.
  define(nav, 'mozMobileMessage', new Quiet({
    getMessages: () => new DOMCursor([]),
    getThreads: () => new DOMCursor([]),
    getMessage: () => refuse('NotFoundError'),
    delete: () => request(Promise.resolve([])),
    markMessageRead: (id, read) => request(Promise.resolve(read)),
    retrieveMMS: () => refuse('NoSimCardError'),
    getSmscAddress: () => request(Promise.resolve('')),
    getSegmentInfoForText: text => request(Promise.resolve({
      segments: Math.ceil(text.length / 160), charsPerSegment: 160,
      charsAvailableInLastSegment: 160 - (text.length % 160 || 160)
    })),
    send: () => refuse('NoSimCardError'),
    sendMMS: () => refuse('NoSimCardError')
  }));

  if (!nav.battery) {
    class Battery extends EventTarget {}
    handlers(Battery.prototype, 'chargingchange', 'levelchange',
      'chargingtimechange', 'dischargingtimechange');
    const battery = Object.assign(new Battery(), {
      charging: true, level: 1, chargingTime: 0, dischargingTime: Infinity
    });
    const update = real => {
      for (const name of ['charging', 'level']) {
        if (battery[name] !== real[name]) {
          battery[name] = real[name];
          fire(battery, name + 'change');
        }
      }
    };
    const phones = device('battery');
    if (phones) {
      update(phones);
    } else if (nav.getBattery) {
      nav.getBattery().then(real => {
        for (const type of ['chargingchange', 'levelchange']) {
          real.addEventListener(type, () => update(real));
        }
        update(real);
      }, () => {});
    }
    deviceHooks.set('battery', update);
    defineGetter(nav, 'battery', () => battery);
    define(nav, 'getBattery', () => Promise.resolve(battery));
  }

  // The engine lets go of them by itself when the page ends. Only what can be
  // seen keeps the screen on.
  let wakeLocks = 0;
  define(nav, 'requestWakeLock', topic => {
    if (nav.b2g && nav.b2g.requestWakeLock) {
      return nav.b2g.requestWakeLock(topic); // engine 123
    }
    const id = ++wakeLocks;
    let wanted = true;
    let state = null;
    const tell = () => {
      const next = !wanted ? null : !doc.hidden;
      if (next !== state) {
        state = next;
        call(next === null ? 'awake.let' : 'awake.hold',
          { topic, id, visible: !!next })
          .catch(e => console.warn(`${topic} stays as it is: ${e.message}`));
      }
    };
    doc.addEventListener('visibilitychange', tell);
    tell();
    return {
      topic,
      unlock() {
        wanted = false;
        doc.removeEventListener('visibilitychange', tell);
        tell();
      }
    };
  });
  // No modem yet: a phone without SIM cards, rather than one that lacks the
  // interface. The telephony service takes these places later.
  if (!('mozIccManager' in nav)) {
    const cards = new (class MozIccManager extends EventTarget {
      get iccIds() { return []; }
      getIccById() { return null; }
    })();
    cards.oniccdetected = cards.oniccundetected = null;
    define(nav, 'mozIccManager', cards);
  }

  // Without a phone's Wi-Fi this is one that is switched off, with nothing in
  // reach.
  class MozWifiNetwork {
    constructor(network) {
      Object.assign(this, { bssid: '', security: [], capabilities: [],
        known: false, connected: false, hidden: false }, network);
      if (this.known && this.security.length) {
        this.password = '*'; // the phone remembers it, nobody has to type it
      }
    }
  }
  if (!('mozWifiManager' in nav)) {
    define(win, 'MozWifiNetwork', MozWifiNetwork);
    let now = device('wifi') || { enabled: false, mac: '',
      status: 'disconnected', network: null, info: null };
    const network = () => now.network && new MozWifiNetwork(now.network);
    const wifi = new (class MozWifiManager extends EventTarget {
      get enabled() { return now.enabled; }
      get macAddress() { return now.mac; }
      get connection() { return { status: now.status, network: network() }; }
      get connectionInformation() { return now.info; }
    })();
    handlers(Object.getPrototypeOf(wifi), 'enabled', 'disabled',
      'statuschange', 'connectioninfoupdate', 'stationinfoupdate');
    deviceHooks.set('wifi', value => {
      const was = now;
      now = value;
      if (was.enabled !== now.enabled) {
        fire(wifi, now.enabled ? 'enabled' : 'disabled');
      }
      if (was.status !== now.status ||
          (was.network || {}).id !== (now.network || {}).id) {
        // The end of a connection names the network that is gone.
        fire(wifi, 'statuschange', { status: now.status,
          network: network() || (was.network &&
            new MozWifiNetwork(was.network)) });
      }
      if (now.info && JSON.stringify(was.info) !== JSON.stringify(now.info)) {
        fire(wifi, 'connectioninfoupdate',
          Object.assign({ network: network() }, now.info));
      }
    });
    eventHooks.set('wifi', message => fire(wifi, 'statuschange', {
      status: message.status, network: new MozWifiNetwork(message.network) }));
    const act = (action, network) => {
      const plainOne = network && Object.assign({}, network);
      for (const secret of ['password', 'psk', 'wep']) {
        if (plainOne && plainOne[secret] === '*') {
          delete plainOne[secret];
        }
      }
      return call('wifi.do', { action, network: plainOne });
    };
    const list = action => soon => request(act(action, soon && { soon }).then(
      networks => networks.map(n => new MozWifiNetwork(n))));
    define(wifi, 'getNetworks', list('networks'));
    define(wifi, 'getKnownNetworks', list('known'));
    define(wifi, 'associate', n => request(act('connect', n)));
    define(wifi, 'forget', n => request(act('forget', n)));
    define(wifi, 'getImportedCerts', () =>
      request(Promise.resolve({ ServerCert: [], UserCert: [] })));
    for (const name of ['wps', 'setPowerSavingMode', 'setStaticIpMode',
                        'setHttpProxy', 'importCert', 'deleteCert']) {
      define(wifi, name, () =>
        request(Promise.reject(new Error('NotSupportedError'))));
    }
    define(nav, 'mozWifiManager', wifi);
  }
  // An app is idle when nobody has touched it for some seconds.
  const idlers = new Map();
  const wait = (observer, seconds) => {
    clearTimeout(idlers.get(observer));
    idlers.set(observer, setTimeout(() => {
      idlers.set(observer, null);
      observer.onidle && observer.onidle();
    }, seconds * 1000));
  };
  const awake = () => idlers.forEach((timer, observer) => {
    if (timer === null) {
      observer.onactive && observer.onactive();
    }
    if (idlers.has(observer)) {
      wait(observer, observer.time);
    }
  });
  defineMissing(nav, 'addIdleObserver', observer => {
    if (!idlers.size) {
      ['touchstart', 'mousedown', 'keydown'].forEach(type =>
        win.addEventListener(type, awake, { capture: true, passive: true }));
    }
    wait(observer, observer.time);
  });
  defineMissing(nav, 'removeIdleObserver', observer => {
    clearTimeout(idlers.get(observer));
    idlers.delete(observer);
  });
  define(nav, 'getFeature', name =>
    Promise.resolve(name === 'hardware.memory' ? 2048 : undefined));
  define(nav, 'hasFeature', () => Promise.resolve(false));
  if (device('battery')) {
    define(nav, 'vibrate', pattern => {
      call('vibrate', { pattern: [].concat(pattern) }).catch(() => {});
      return true;
    });
  }
  defineMissing(nav, 'vibrate', () => true);
  defineMissing(nav, 'mozPhoneNumberService', {
    normalize: digits,
    fuzzyMatch: (a, b) =>
      Promise.resolve(digits(a).slice(-7) === digits(b).slice(-7))
  });

  let hour12 = /[ap]m/i.test(
    new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(0));
  defineGetter(nav, 'mozHour12', () => hour12);
  if (bus) {
    settings.createLock().get('locale.hour12').then(result => {
      if (typeof result['locale.hour12'] === 'boolean') {
        onSettingsChange(result);
      }
    }, () => {}); // apps without the settings permission use the default
  }

  // ---- How the phone is held, and what is around it ------------------------

  // compat-system.js has its own of these: it decides.
  const turns = !!device('sensors');
  const lock = orientation => {
    if (turns && !isSystem) {
      call('screen.lock', { orientation }).catch(() => {});
    }
    return true;
  };
  const screenProto = Object.getPrototypeOf(win.screen);
  define(screenProto, 'mozLockOrientation', lock);
  define(screenProto, 'mozUnlockOrientation', () => lock(null));
  const orientationNow = () => win.innerWidth > win.innerHeight ?
    'landscape-primary' : 'portrait-primary';
  defineGetter(screenProto, 'mozOrientation', orientationNow);
  let lastOrientation = orientationNow();
  win.addEventListener('resize', () => {
    if (lastOrientation !== win.screen.mozOrientation) {
      lastOrientation = win.screen.mozOrientation;
      win.screen.dispatchEvent(new Event('mozorientationchange'));
    }
  });

  // The sensors' events, which the engine sends on no computer. A sensor is on
  // while a page that shows listens to it.
  if (turns) {
    const SENSORS = { devicemotion: 'motion', devicelight: 'light',
      userproximity: 'near' };
    const listeners = {}; // type -> what listens
    const use = kind => call('sensor.use', { kind, on: !doc.hidden &&
      listeners[Object.keys(SENSORS).find(t => SENSORS[t] === kind)].size > 0
    }).catch(() => {});
    const { addEventListener, removeEventListener } = win;
    define(win, 'addEventListener', function(type, listener, ...rest) {
      addEventListener.call(this || win, type, listener, ...rest);
      if (Object.hasOwn(SENSORS, type) && listener) {
        (listeners[type] = listeners[type] || new Set()).add(listener);
        use(SENSORS[type]);
      }
    });
    define(win, 'removeEventListener', function(type, listener, ...rest) {
      removeEventListener.call(this || win, type, listener, ...rest);
      if (Object.hasOwn(SENSORS, type) && listeners[type] &&
          listeners[type].delete(listener)) {
        use(SENSORS[type]);
      }
    });
    doc.addEventListener('visibilitychange', () =>
      Object.keys(listeners).forEach(type => use(SENSORS[type])));
    // This sensor speaks up when something changes. The original repeated
    // itself, and screen_auto_brightness.js counts on that.
    let lightTimer = 0;
    deviceHooks.set('light', value => {
      win.clearInterval(lightTimer);
      if (typeof value === 'number') {
        fire(win, 'devicelight', { value });
        lightTimer = win.setInterval(() =>
          fire(win, 'devicelight', { value }), 1000);
      }
    });
    deviceHooks.set('near', near => {
      if (near !== null) {
        fire(win, 'userproximity', { near });
      }
    });
    eventHooks.set('motion', ({ x, y, z }) => fire(win, 'devicemotion', {
      accelerationIncludingGravity: { x, y, z }, acceleration: null,
      rotationRate: null, interval: 100
    }));
  }

  // ---- Names that lost their prefix or were removed ---------------------

  const documentProto = win.Document.prototype;
  if (!('mozHidden' in documentProto)) {
    defineGetter(documentProto, 'mozHidden', function() {
      return this.hidden;
    });
    defineGetter(documentProto, 'mozVisibilityState', function() {
      return this.visibilityState;
    });
    doc.addEventListener('visibilitychange', () =>
      doc.dispatchEvent(new Event('mozvisibilitychange')));
  }
  defineMissing(win.Element.prototype, 'mozMatchesSelector',
    win.Element.prototype.matches);
  if (!('mozSrcObject' in win.HTMLMediaElement.prototype)) {
    defineGetter(win.HTMLMediaElement.prototype, 'mozSrcObject',
      function() { return this.srcObject; },
      function(stream) { this.srcObject = stream; });
  }
  // Apps free an image with src = '', which now reports a loading error.
  const imageSrc = Object.getOwnPropertyDescriptor(
    win.HTMLImageElement.prototype, 'src');
  defineGetter(win.HTMLImageElement.prototype, 'src', imageSrc.get,
    function(value) {
      if (value === '') {
        this.removeAttribute('src');
      } else {
        imageSrc.set.call(this, value);
      }
    });
  // Notification.get() is only there for pages that may use it.
  if (win.Notification) {
    defineMissing(win.Notification, 'get', () => Promise.resolve([]));
  }

  // Removed from the engine; Gaia sorts and compares files by it.
  if (!('lastModifiedDate' in win.File.prototype)) {
    defineGetter(win.File.prototype, 'lastModifiedDate', function() {
      return new Date(this.lastModified);
    });
  }

  defineMissing(win, 'mozRequestAnimationFrame',
    win.requestAnimationFrame.bind(win));
  defineMissing(win, 'mozCancelAnimationFrame',
    win.cancelAnimationFrame.bind(win));
  defineMissing(win, 'KeyEvent', win.KeyboardEvent);

  // Gaia's components use a library of this name if there is one, and would
  // take the browser's unrelated scheduler for it.
  define(win, 'scheduler', undefined);

  // Gaia assigns its own document.l10n. Gecko now has a read-only one.
  define(doc, 'l10n', undefined);

  defineMissing(Promise, 'defer', function() {
    const deferred = {};
    deferred.promise = new Promise((resolve, reject) => {
      deferred.resolve = resolve;
      deferred.reject = reject;
    });
    return deferred;
  });

  function generics(target, proto, names) {
    for (const name of names) {
      if (!(name in target)) {
        Object.defineProperty(target, name, {
          value: (self, ...args) => proto[name].apply(self, args),
          writable: true, configurable: true
        });
      }
    }
  }
  generics(Array, Array.prototype, ['concat', 'every', 'filter', 'forEach',
    'indexOf', 'join', 'lastIndexOf', 'map', 'pop', 'push', 'reduce',
    'reduceRight', 'reverse', 'shift', 'slice', 'some', 'sort', 'splice',
    'unshift']);
  generics(String, String.prototype, ['charAt', 'charCodeAt', 'concat',
    'contains', 'endsWith', 'includes', 'indexOf', 'lastIndexOf', 'match',
    'replace', 'search', 'slice', 'split', 'startsWith', 'substr',
    'substring', 'toLowerCase', 'toUpperCase', 'trim'].filter(
    name => name in String.prototype));
  if (!String.prototype.contains) {
    Object.defineProperty(String.prototype, 'contains', {
      value: String.prototype.includes, writable: true, configurable: true
    });
  }

  if (!Date.prototype.toLocaleFormat) {
    const pad = (n, fill) => String(n).padStart(2, fill || '0');
    const intl = options => date => date.toLocaleString(undefined, options);
    const FORMATS = {
      a: intl({ weekday: 'short' }), A: intl({ weekday: 'long' }),
      b: intl({ month: 'short' }), B: intl({ month: 'long' }),
      h: intl({ month: 'short' }),
      c: intl({ dateStyle: 'medium', timeStyle: 'medium' }),
      x: intl({ dateStyle: 'short' }), X: intl({ timeStyle: 'medium' }),
      d: d => pad(d.getDate()), e: d => pad(d.getDate(), ' '),
      H: d => pad(d.getHours()), I: d => pad(d.getHours() % 12 || 12),
      k: d => pad(d.getHours(), ' '),
      l: d => String(d.getHours() % 12 || 12),
      m: d => pad(d.getMonth() + 1), M: d => pad(d.getMinutes()),
      S: d => pad(d.getSeconds()), y: d => pad(d.getFullYear() % 100),
      Y: d => String(d.getFullYear()), p: d => d.getHours() < 12 ? 'AM' : 'PM',
      '%': () => '%'
    };
    Object.defineProperty(Date.prototype, 'toLocaleFormat', {
      value(format) {
        return format.replace(/%[-_]?([a-zA-Z%])/g, (all, key) =>
          FORMATS[key] ? FORMATS[key](this) : all);
      },
      writable: true, configurable: true
    });
  }

  // ---- Kinds of windows ----------------------------------------------------

  // window.open(url, name, 'attention') asks for a window that covers the lock
  // screen. Newer engines keep the third argument to themselves, so the page
  // tells the system the kind first; compat-system.js asks for it.
  if (!isSystem && bus) {
    const open = win.open;
    define(win, 'open', function(url, name, features, ...rest) {
      if (features) {
        // Not through call(): it has to go out before the window does.
        bus.call('frame.window', { kind: String(features) }).catch(() => {});
      }
      return open.call(win, url, name, features, ...rest);
    });
  }

  // ---- Shadow DOM v0 -----------------------------------------------------
  // `modernize.mjs` turned <content select="x"> into <slot data-select="x">.
  // Those slots get a name here, and matching children are sent to it. All
  // other children go to the plain <slot> at once, without our help, which
  // matters to code that measures an element right after adding it.

  function assignSlots(host, root) {
    const slots = [...root.querySelectorAll('slot')];
    const chosen = slots.filter(slot =>
      slot.dataset.select && slot.dataset.select !== '*');
    if (!chosen.length) {
      return;
    }
    chosen.forEach((slot, n) => { slot.name = 'rhea-' + n; });
    // The first slot in the tree that matches wins, as before.
    const plain = slots.findIndex(slot => !chosen.includes(slot));
    const first = plain === -1 ? chosen :
      chosen.filter(slot => slots.indexOf(slot) < plain);
    for (const child of host.children) {
      const slot = first.find(slot => child.matches(slot.dataset.select));
      const name = slot ? slot.name : '';
      if (child.slot !== name) {
        child.slot = name;
      }
    }
  }

  define(win.Element.prototype, 'createShadowRoot', function() {
    if (this.shadowRoot) {
      this.shadowRoot.textContent = '';
      return this.shadowRoot;
    }
    const root = this.attachShadow({ mode: 'open' });
    const update = () => assignSlots(this, root);
    root.appendChild = function(node) {
      const result = win.Node.prototype.appendChild.call(this, node);
      update();
      return result;
    };
    new MutationObserver(update).observe(this, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ['class', 'l10n-action', 'data-icon', 'hidden']
    });
    new MutationObserver(update).observe(root, {
      childList: true, subtree: true
    });
    return root;
  });

  // Gaia's components move their :host and ::content rules into the page when
  // the engine does not know :host. They need that path, as ::content is gone.
  const querySelector = win.Element.prototype.querySelector;
  win.Element.prototype.querySelector = function(selector) {
    if (selector === ':host') {
      throw new DOMException('No shadow CSS', 'SyntaxError');
    }
    return querySelector.call(this, selector);
  };

  // ---- document.registerElement -----------------------------------------

  const definitions = new Map(); // tag name -> constructor for the engine
  const waitingDefinitions = new Map();
  const plainDocument = doc.implementation.createHTMLDocument('');

  const kebab = name => name.replace(/[A-Z]/g, c => '-' + c.toLowerCase());

  // The old API reported every attribute. The new one wants a list, so take
  // each name the component declares or mentions in its callbacks.
  function watchedAttributes(proto) {
    const names = new Set();
    for (const key of ['_attrs', 'attrs']) {
      const attrs = proto[key];
      if (attrs && typeof attrs === 'object') {
        Object.keys(attrs).forEach(name => names.add(kebab(name)));
      }
    }
    for (const key of ['attributeChangedCallback', 'attributeChanged']) {
      if (typeof proto[key] === 'function') {
        const source = Function.prototype.toString.call(proto[key]);
        for (const match of source.matchAll(/['"]([a-z][a-z0-9-]*)['"]/g)) {
          names.add(match[1]);
        }
      }
    }
    return [...names];
  }

  function defineElement(name, proto) {
    const watched = watchedAttributes(proto);

    const Element = function() {
      const el = Reflect.construct(win.HTMLElement, [], new.target);
      const before = new Map(watched.filter(attr => el.hasAttribute(attr))
        .map(attr => [attr, el.getAttribute(attr)]));
      el.__rheaInitial = new Set(before.keys());
      if (el.createdCallback) {
        el.createdCallback();
      }
      // Changes made while the element was being created were reported too.
      if (el.attributeChangedCallback) {
        for (const attr of watched) {
          const old = before.has(attr) ? before.get(attr) : null;
          const now = el.getAttribute(attr);
          if (now !== old) {
            attributeChanged.call(el, attr, old, now);
          }
        }
      }
      return el;
    };
    Element.prototype = proto;
    Element.observedAttributes = watched;

    const attributeChanged = proto.attributeChangedCallback;
    if (attributeChanged) {
      // Attributes present from the start were not reported in the old API.
      define(proto, 'attributeChangedCallback', function(attr, from, to) {
        // Nor was setting an attribute to the value it already has.
        if (from === to || (from === null && this.__rheaInitial &&
            this.__rheaInitial.delete(attr))) {
          return;
        }
        attributeChanged.call(this, attr, from, to);
      });
    }
    define(proto, 'connectedCallback', function() {
      if (this.attachedCallback) {
        this.attachedCallback();
      }
    });
    define(proto, 'disconnectedCallback', function() {
      if (this.detachedCallback) {
        this.detachedCallback();
      }
    });

    definitions.set(name, Element);
    win.customElements.define(name, Element);
  }

  function flushDefinitions() {
    for (const [name, proto] of waitingDefinitions) {
      waitingDefinitions.delete(name);
      defineElement(name, proto);
    }
  }

  define(documentProto, 'registerElement', function(name, options) {
    name = String(name).toLowerCase();
    if (definitions.has(name) || waitingDefinitions.has(name)) {
      throw new DOMException(name + ' is already registered',
        'NotSupportedError');
    }
    const proto = (options && options.prototype) ||
      Object.create(win.HTMLElement.prototype);
    const create = function() {
      return doc.createElement(name);
    };
    create.prototype = proto;
    define(proto, 'constructor', create);
    // The parser may not run code that adds children or attributes to an
    // element it is creating. Wait until it is done, then upgrade in place.
    if (doc.readyState === 'loading') {
      waitingDefinitions.set(name, proto);
    } else {
      defineElement(name, proto);
    }
    return create;
  });

  doc.addEventListener('readystatechange', flushDefinitions, {
    once: true, capture: true
  });

  const createElement = documentProto.createElement;
  documentProto.createElement = function(name, options) {
    const key = String(name).toLowerCase();
    if (this === doc && waitingDefinitions.has(key)) {
      const proto = waitingDefinitions.get(key);
      waitingDefinitions.delete(key);
      defineElement(key, proto);
    }
    if (this !== doc || !definitions.has(key)) {
      return createElement.call(this, name, options);
    }
    // createElement() has the same restriction as the parser. An element from
    // another document is still plain, so it can be upgraded instead.
    const el = doc.adoptNode(createElement.call(plainDocument, name));
    win.customElements.upgrade(el);
    return el;
  };

  // ---- Dark pages -----------------------------------------------------------

  // The engine tells every page, websites too, which colours the user likes.
  // The system app is no such page: its js/rhea_dark.js reads the setting.
  if (!isSystem) {
    const dark = win.matchMedia('(prefers-color-scheme: dark)');
    const follow = () =>
      doc.documentElement.classList.toggle('rh-dark', dark.matches);
    follow();
    dark.addEventListener('change', follow);
  }

  // ---- Forms ---------------------------------------------------------------

  // Gaia puts its dialogs and lists into forms, and a button there sends the
  // form. Without an address that only loads the app's page again.
  win.addEventListener('submit', event => {
    if (!event.target.hasAttribute('action')) {
      event.preventDefault();
    }
  }, true);

  // ---- Titles start a search ----------------------------------------------

  // The first page of every app. Pages below it have a way back instead,
  // dialogs have buttons to end them, and first-time setup has nothing to
  // search yet.
  if (bus && !isSystem && !/^(?:ftu|keyboard)\./.test(win.location.hostname)) {
    doc.documentElement.classList.add('rh-titles');
    const TITLE = 'gaia-header:is(:not([action]), [action="menu"], [root])' +
      ':not([no-search], :has(> button:is([type="reset"], [type="submit"])))' +
      ' > h1';
    win.addEventListener('click', event => {
      if (!event.defaultPrevented && event.target.closest &&
          event.target.closest(TITLE)) {
        call('search.open');
      }
    });
  }

  // ---- For the other files in this folder ---------------------------------

  define(win, '__rheaCompat', {
    bus, call, ready, define, defineMissing, defineGetter, handlers, fire,
    request, refuse, encode, decode, allApps, DOMRequest, DOMCursor,
    messageHooks, incoming, phone, device, deviceHooks, eventHooks,
    deliverMessage
  });
  Object.defineProperty(win, '__rheaCompat', { enumerable: false });
})(window);
