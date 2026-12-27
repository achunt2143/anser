/* navigator.mozBluetooth, as Firefox OS 2.5 had it (its second version), for
 * the apps that ask for Bluetooth. What happens in the phone is known to its
 * service (anser.d/bluetooth.py), which sends the whole state at each change;
 * here that becomes the objects and events the apps expect. */
(function(win) {
  'use strict';

  const { call, phone, device, deviceHooks, eventHooks, define, defineGetter,
    handlers, fire, request } = win.__rheaCompat;
  const first = device('bluetooth');
  if (!first || 'mozBluetooth' in win.navigator) {
    return;
  }

  const PROFILES = { 0x111e: 'hfp', 0x110d: 'a2dp', 0x1124: 'hid' };
  const profileOf = id => PROFILES[Number(id)];

  class BluetoothDevice extends EventTarget {
    constructor(info) {
      super();
      this._info = info;
    }
    get address() { return this._info.address; }
    get name() { return this._info.name; }
    get cod() { return this._info.cod; }
    get paired() { return this._info.paired; }
    get uuids() { return this._info.uuids; }
    fetchUuids() { return Promise.resolve(this.uuids); }
    _update(info) {
      const attrs = ['name', 'cod', 'paired', 'uuids'].filter(key =>
        JSON.stringify(this._info[key]) !== JSON.stringify(info[key]));
      this._info = info;
      if (attrs.length) {
        fire(this, 'attributechanged', { attrs });
      }
    }
  }
  handlers(BluetoothDevice.prototype, 'attributechanged');
  define(win, 'BluetoothDevice', BluetoothDevice);

  const devices = new Map(); // address -> BluetoothDevice
  const deviceOf = info => {
    const known = devices.get(info.address);
    if (known) {
      known._update(info);
      return known;
    }
    const fresh = new BluetoothDevice(info);
    devices.set(info.address, fresh);
    return fresh;
  };

  class BluetoothDiscoveryHandle extends EventTarget {}
  handlers(BluetoothDiscoveryHandle.prototype, 'devicefound');

  class BluetoothPairingHandle {
    constructor(question) {
      this._id = question.id;
      this.passkey = question.passkey;
    }
    accept() { return this._answer({ ok: true }); }
    reject() { return this._answer({ ok: false }); }
    setPinCode(pin) { return this._answer({ ok: true, pin }); }
    _answer(answer) {
      return phone('bluetooth.answer',
        Object.assign({ id: this._id }, answer)).then(() => {});
    }
  }

  // Only the Bluetooth app shows pairing requests. It is started for one, so
  // the request is usually there before anyone listens.
  class BluetoothPairingListener extends EventTarget {
    addEventListener(...args) {
      super.addEventListener(...args);
      if (!this._asked) {
        this._asked = true;
        phone('bluetooth.question').then(q => q && this._ask(q));
      }
    }
    _ask(question) {
      if (this._last !== question.id && this._asked) {
        this._last = question.id;
        fire(this, { displaypasskey: 'displaypasskeyreq',
          enterpincode: 'enterpincodereq', consent: 'pairingconsentreq',
          confirmation: 'pairingconfirmationreq' }[question.method], {
          address: question.address, deviceName: question.deviceName,
          handle: new BluetoothPairingHandle(question)
        });
      }
    }
  }
  handlers(BluetoothPairingListener.prototype, 'displaypasskeyreq',
    'enterpincodereq', 'pairingconfirmationreq', 'pairingconsentreq');

  let now = first;
  let search = null;
  const isBluetoothApp = /^bluetooth\./.test(win.location.hostname);

  class BluetoothAdapter extends EventTarget {
    get state() { return now.state; }
    get address() { return now.address; }
    get name() { return now.name; }
    get discoverable() { return now.discoverable; }
    get discovering() { return now.discovering; }

    enable() { return phone('bluetooth.enable', { on: true }).then(() => {}); }
    disable() { return phone('bluetooth.enable', { on: false }).then(() => {}); }
    setName(name) { return phone('bluetooth.name', { name }).then(() => {}); }
    setDiscoverable(on) {
      return phone('bluetooth.discoverable', { on: !!on }).then(() => {});
    }
    startDiscovery() {
      search = new BluetoothDiscoveryHandle();
      const mine = search;
      // Whoever asked gets the handle first, and then what is known already.
      return phone('bluetooth.discover', { on: true }).then(() => mine);
    }
    stopDiscovery() {
      return phone('bluetooth.discover', { on: false }).then(() => {});
    }
    pair(address) {
      return phone('bluetooth.pair', { address }).then(() => {});
    }
    unpair(address) {
      return phone('bluetooth.unpair', { address }).then(() => {});
    }
    getPairedDevices() { return now.devices.map(deviceOf); }
    getConnectedDevices(service) {
      const profile = profileOf(service);
      return request(Promise.resolve(now.devices.filter(info => profile ?
        info.profiles[profile] : info.connected).map(deviceOf)));
    }
    connect(target) {
      return request(phone('bluetooth.connect', { address: target.address }));
    }
    disconnect(target) {
      return request(phone('bluetooth.disconnect',
        { address: target.address }));
    }
    sendFile(address, blob) {
      const name = (blob.name || 'file').split('/').pop();
      return blob.arrayBuffer()
        .then(data => call('file.out', { name, data }))
        .then(path => phone('bluetooth.send', { address, path,
          type: blob.type })).then(() => {});
    }
    stopSendingFile(address) {
      return phone('bluetooth.stop', { address }).then(() => {});
    }
    confirmReceivingFile(address, ok) {
      return phone('bluetooth.receive', { address, ok: !!ok }).then(() => {});
    }

    // A headset for calls needs the modem's side, which is not there yet.
    isScoConnected() { return request(Promise.resolve(false)); }
    connectSco() { return this._later(); }
    disconnectSco() { return request(Promise.resolve()); }
    answerWaitingCall() { return this._later(); }
    ignoreWaitingCall() { return this._later(); }
    toggleCalls() { return this._later(); }
    _later() { return request(Promise.reject(new Error('NotSupportedError'))); }
    sendMediaMetaData() { return request(Promise.resolve()); }
    sendMediaPlayStatus() { return request(Promise.resolve()); }
  }
  handlers(BluetoothAdapter.prototype, 'attributechanged', 'devicepaired',
    'deviceunpaired', 'pairingaborted', 'hfpstatuschanged',
    'a2dpstatuschanged', 'hidstatuschanged', 'scostatuschanged',
    'requestmediaplaystatus');

  const adapter = new BluetoothAdapter();
  adapter.pairingReqs = isBluetoothApp ? new BluetoothPairingListener() : null;

  class BluetoothManager extends EventTarget {
    get defaultAdapter() { return adapter; }
    getAdapters() { return [adapter]; }
  }
  handlers(BluetoothManager.prototype, 'attributechanged', 'adapteradded',
    'adapterremoved');
  define(win.navigator, 'mozBluetooth', new BluetoothManager());

  deviceHooks.set('bluetooth', value => {
    const was = now;
    now = value;
    const attrs = ['state', 'address', 'name', 'discoverable', 'discovering']
      .filter(key => was[key] !== now[key]);
    const before = new Map(was.devices.map(info => [info.address, info]));
    const after = new Map(now.devices.map(info => [info.address, info]));
    now.devices.forEach(deviceOf);
    if (attrs.length) {
      fire(adapter, 'attributechanged', { attrs });
    }
    for (const [address, info] of after) {
      if (!before.has(address) && was.state === 'enabled') {
        fire(adapter, 'devicepaired', { device: deviceOf(info) });
      }
    }
    for (const [address, info] of before) {
      if (!after.has(address) && now.state === 'enabled') {
        deviceOf(Object.assign({}, info, { paired: false }));
        fire(adapter, 'deviceunpaired', { address });
      }
    }
    const none = { profiles: {} };
    for (const address of new Set([...before.keys(), ...after.keys()])) {
      const old = (before.get(address) || none).profiles;
      const current = (after.get(address) || none).profiles;
      for (const profile of ['hfp', 'a2dp', 'hid']) {
        if (!!old[profile] !== !!current[profile]) {
          fire(adapter, profile + 'statuschanged',
            { address, status: !!current[profile] });
        }
      }
    }
  });

  eventHooks.set('bluetooth', event => {
    if (event.kind === 'found' && search) {
      fire(search, 'devicefound', { device: deviceOf(event.device) });
    } else if (event.kind === 'asking' && adapter.pairingReqs) {
      adapter.pairingReqs._ask(event.question);
    } else if (event.kind === 'aborted') {
      fire(adapter, 'pairingaborted');
    }
  });
})(window);
