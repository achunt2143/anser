/* The phone, as Firefox OS 2.5 had it: navigator.mozTelephony,
 * mozMobileConnections, mozIccManager, mozVoicemail, mozCellBroadcast and
 * mozMobileMessage, for the apps whose manifests ask for them. What happens in
 * the modem is known to the phone's service (anser.d/phone.py and sms.py),
 * which sends the whole state at each change; here that becomes the objects
 * and events the apps expect. Without a modem nothing of this is there, except
 * for the empty stand-ins of compat.js. */
(function(win) {
  'use strict';

  const { phone, device, deviceHooks, eventHooks, incoming, define,
    defineGetter, handlers, fire, request, refuse, DOMCursor } =
    win.__rheaCompat;
  const nav = win.navigator;
  // One that is asleep, or went away, has a state all the same.
  if (device('modem') === undefined) {
    return;
  }
  const NOTHING = { radio: null, card: null, automatic: true,
    technologies: [], voicemail: { waiting: false, count: 0, number: null },
    voice: { connected: false, state: 'notSearching', roaming: false,
      type: null, emergencyCallsOnly: false, network: null,
      relSignalStrength: null, signalStrength: null, cell: null },
    data: { connected: false, state: 'notSearching', roaming: false,
      type: null, emergencyCallsOnly: false, network: null,
      relSignalStrength: null, signalStrength: null, cell: null } };
  let modem = device('modem') || NOTHING;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---- The card -------------------------------------------------------------

  const LOCKS = { pin: 'pin', pin2: 'pin2', puk: 'puk', puk2: 'puk2',
    fdn: 'pin2' };
  // A wrong code comes back with the number of attempts that are left.
  const withTries = (type, promise) => request(promise.catch(e => {
    const error = new Error(e.message);
    error.retryCount = (modem.card && modem.card.tries || {})[LOCKS[type]];
    throw error;
  }));

  class MozIcc extends EventTarget {
    constructor(card) {
      super();
      this._card = card;
    }
    get iccInfo() {
      const { iccid, mcc, mnc, spn, msisdn, state } = this._card;
      return state === 'unknown' ? null : { iccType: 'usim', iccid, mcc, mnc,
        spn, msisdn, isDisplayNetworkNameRequired: true,
        isDisplaySpnRequired: false };
    }
    get cardState() { return this._card.state; }
    getCardLock(type) {
      return request(Promise.resolve({ lockType: type, enabled: type === 'fdn' ?
        this._card.fdn : this._card.locks.includes(LOCKS[type] || type) }));
    }
    unlockCardLock({ lockType, pin, puk, newPin }) {
      return withTries(lockType,
        phone('modem.unlock', { type: lockType, pin, puk, newPin }));
    }
    setCardLock({ lockType, pin, pin2, enabled, newPin }) {
      return withTries(lockType, phone('modem.lock',
        { type: LOCKS[lockType], pin: pin || pin2, enabled, newPin }));
    }
    getCardLockRetryCount(type) {
      return request(Promise.resolve(
        { lockType: type, retryCount: this._card.tries[LOCKS[type]] }));
    }
    readContacts(type) {
      return type !== 'adn' ? request(Promise.resolve([])) :
        request(phone('modem.contacts').then(list => list.map((c, i) => ({
          id: this._card.iccid + (i + 1), name: [c.name], email: [],
          tel: c.numbers.map(value => ({ value, type: ['mobile'] }))
        }))));
    }
    updateContact() { return refuse('RequestNotSupported'); }
    getServiceState() { return Promise.resolve(false); }
    matchMvno() { return refuse('RequestNotSupported'); }
    sendStkResponse() {}
    sendStkMenuSelection() {}
    sendStkTimerExpiration() {}
    sendStkEventDownload() {}
  }
  handlers(MozIcc.prototype, 'cardstatechange', 'iccinfochange', 'stkcommand',
    'stksessionend');

  let icc = modem.card && new MozIcc(modem.card);
  const icc_id = card => card && card.iccid;
  const iccManager = new (class MozIccManager extends EventTarget {
    get iccIds() { return icc ? [icc_id(modem.card)] : []; }
    getIccById(id) { return icc && id === icc_id(modem.card) ? icc : null; }
  })();
  handlers(Object.getPrototypeOf(iccManager), 'iccdetected', 'iccundetected');
  define(nav, 'mozIccManager', iccManager);

  const cardChanged = (card, before) => {
    if (icc_id(card) !== icc_id(before)) {
      if (icc) {
        icc = null;
        fire(iccManager, 'iccundetected', { iccId: before.iccid });
      }
      if (card) {
        icc = new MozIcc(card);
        fire(iccManager, 'iccdetected', { iccId: card.iccid });
      }
      fire(connection, 'iccchange');
    } else if (card) {
      const info = icc.iccInfo;
      icc._card = card;
      if (card.state !== before.state) {
        fire(icc, 'cardstatechange');
      }
      if (!same(info, icc.iccInfo)) {
        fire(icc, 'iccinfochange');
      }
    }
  };

  // ---- Network ----------------------------------------------------------------

  const KINDS = { any: 'lte/wcdma/gsm', lte: 'lte/wcdma/gsm',
    umts: 'wcdma/gsm-auto', gsm: 'gsm' };
  const TYPES = { gsm: 'gsm', umts: 'wcdma', lte: 'lte' };
  const VOICE = 1;
  class MozMobileConnection extends EventTarget {
    get voice() { return modem.voice; }
    get data() { return modem.data; }
    get iccId() { return icc ? icc_id(modem.card) : null; }
    get radioState() { return modem.radio; }
    get networkSelectionMode() {
      return modem.automatic ? 'automatic' : 'manual';
    }
    get supportedNetworkTypes() {
      return modem.technologies.map(name => TYPES[name] || name);
    }
    get lastKnownNetwork() {
      const net = modem.voice.network;
      return net && net.mcc ? `${net.mcc}-${net.mnc}` : null;
    }
    get lastKnownHomeNetwork() {
      const card = modem.card;
      return card && card.mcc ? `${card.mcc}-${card.mnc}` : null;
    }
    getNetworks() {
      return request(phone('modem.networks').then(list => list.map(net => {
        ids.set(`${net.mcc}-${net.mnc}`, net.id);
        delete net.id;
        return net;
      })));
    }
    selectNetwork({ mcc, mnc }) {
      return request(phone('modem.select', { id: ids.get(`${mcc}-${mnc}`) }));
    }
    selectNetworkAutomatically() { return request(phone('modem.select')); }
    getPreferredNetworkType() {
      return request(phone('modem.kind').then(kind => KINDS[kind]));
    }
    setPreferredNetworkType(type) {
      const kind = /lte/.test(type) ? 'any' : /wcdma/.test(type) ? 'umts' :
        'gsm';
      return request(phone('modem.kind', { kind }));
    }
    getRoamingPreference() { return request(Promise.resolve('any')); }
    setRoamingPreference() { return refuse('RequestNotSupported'); }
    getVoicePrivacyMode() { return refuse('RequestNotSupported'); }
    setVoicePrivacyMode() { return refuse('RequestNotSupported'); }
    setRadioEnabled(on) { return request(phone('modem.radio', { on: !!on })); }
    getCallForwardingOption(reason) {
      return request(phone('modem.divert', { reason }).then(now => [{
        active: !!now.number, reason, number: now.number || null,
        timeSeconds: now.seconds, serviceClass: VOICE, action: 0
      }]));
    }
    setCallForwardingOption({ action, reason, number }) {
      // 1 and 3 switch it on, 0 and 4 off.
      const on = action === 1 || action === 3;
      return request(phone('modem.divert', { reason,
        number: on ? number : '' }).then(() => {
          fire(this, 'cfstatechange', { success: true, action, reason,
            number, timeSeconds: 0, serviceClass: VOICE });
        }));
    }
    getCallWaitingOption() {
      return request(phone('modem.settings').then(now =>
        now.waiting ? VOICE : 0));
    }
    setCallWaitingOption(waiting) {
      return request(phone('modem.settings', { waiting: !!waiting }));
    }
    getCallingLineIdRestriction() {
      const N = { permanent: 1, on: 3, off: 4, disabled: 0 };
      return request(phone('modem.settings').then(now =>
        ({ n: now.hide, m: N[now.network] || 0 })));
    }
    setCallingLineIdRestriction(hide) {
      return request(phone('modem.settings', { hide }));
    }
    getCallBarringOption({ program, serviceClass }) {
      return request(phone('modem.bar', { program }).then(enabled =>
        ({ program, enabled, serviceClass })));
    }
    setCallBarringOption({ program, enabled, password }) {
      return request(phone('modem.bar', { program, enabled, password }));
    }
    changeCallBarringPassword({ pin, newPin }) {
      return request(phone('modem.bar.password', { pin, newPin }));
    }
    exitEmergencyCbMode() { return request(Promise.resolve()); }
  }
  const ids = new Map(); // "mcc-mnc" -> the operator's name in the service
  Object.entries({ ICC_SERVICE_CLASS_VOICE: 1, ICC_SERVICE_CLASS_DATA: 2,
    ICC_SERVICE_CLASS_FAX: 4, ICC_SERVICE_CLASS_SMS: 8,
    ICC_SERVICE_CLASS_DATA_SYNC: 16, ICC_SERVICE_CLASS_DATA_ASYNC: 32,
    ICC_SERVICE_CLASS_PACKET: 64, ICC_SERVICE_CLASS_PAD: 128,
    ICC_SERVICE_CLASS_MAX: 128,
    CALL_FORWARD_ACTION_DISABLE: 0, CALL_FORWARD_ACTION_ENABLE: 1,
    CALL_FORWARD_ACTION_QUERY_STATUS: 2, CALL_FORWARD_ACTION_REGISTRATION: 3,
    CALL_FORWARD_ACTION_ERASURE: 4, CALL_FORWARD_REASON_UNCONDITIONAL: 0,
    CALL_FORWARD_REASON_MOBILE_BUSY: 1, CALL_FORWARD_REASON_NO_REPLY: 2,
    CALL_FORWARD_REASON_NOT_REACHABLE: 3,
    CALL_BARRING_PROGRAM_ALL_OUTGOING: 0,
    CALL_BARRING_PROGRAM_OUTGOING_INTERNATIONAL: 1,
    CALL_BARRING_PROGRAM_OUTGOING_INTERNATIONAL_EXCEPT_HOME: 2,
    CALL_BARRING_PROGRAM_ALL_INCOMING: 3,
    CALL_BARRING_PROGRAM_INCOMING_ROAMING: 4,
    CLIR_DEFAULT: 0, CLIR_INVOCATION: 1, CLIR_SUPPRESSION: 2
  }).forEach(([name, value]) => {
    define(MozMobileConnection, name, value);
    define(MozMobileConnection.prototype, name, value);
  });
  handlers(MozMobileConnection.prototype, 'voicechange', 'datachange',
    'ussdreceived', 'dataerror', 'cfstatechange', 'emergencycbmodechange',
    'iccchange', 'radiostatechange', 'clirmodechange', 'otastatuschange');
  const connection = new MozMobileConnection();
  define(win, 'MozMobileConnection', MozMobileConnection);
  define(nav, 'mozMobileConnections', Object.assign([connection],
    { item: i => [connection][i] || null }));

  // ---- Voicemail ----------------------------------------------------------------

  const voicemail = new (class MozVoicemail extends EventTarget {
    getStatus() {
      const { waiting, count, number } = modem.voicemail;
      return { serviceId: 0, hasMessages: waiting,
        messageCount: count || (waiting ? -1 : 0), returnNumber: number,
        returnMessage: null };
    }
    getNumber() { return modem.voicemail.number || ''; }
    getDisplayName() { return ''; }
  })();
  handlers(Object.getPrototypeOf(voicemail), 'statuschanged');
  define(nav, 'mozVoicemail', voicemail);

  deviceHooks.set('modem', next => {
    const before = modem;
    modem = next || NOTHING;
    if (!same(before.card, modem.card)) {
      cardChanged(modem.card, before.card);
    }
    if (before.radio !== modem.radio) {
      fire(connection, 'radiostatechange');
    }
    if (!same(before.voice, modem.voice)) {
      fire(connection, 'voicechange');
    }
    if (!same(before.data, modem.data)) {
      fire(connection, 'datachange');
    }
    if (!same(before.voicemail, modem.voicemail)) {
      fire(voicemail, 'statuschanged', { status: voicemail.getStatus() });
    }
  });

  // An answer to the operator's question, from the message 'ussd-received'.
  incoming.set('ussd-received', detail => Object.assign({}, detail, {
    session: detail.session ? {
      send: text => phone('modem.ussd', { text }).then(() => null),
      cancel: () => phone('modem.ussd').catch(() => {})
    } : null
  }));

  // ---- Calls ----------------------------------------------------------------------

  if (device('calls') !== undefined) {
    let now = device('calls') || { list: [], speaker: false, muted: false };
    const known = new Map(); // the service's name of it -> TelephonyCall

    class TelephonyCall extends EventTarget {
      constructor(info) {
        super();
        this._info = info;
        this._state = info.state;
        this._leaving = false;
        this.serviceId = 0;
        this.secondId = null;
        this.disconnectedReason = null;
        this.error = null;
        this.switchable = true;
        this.mergeable = true;
      }
      get id() {
        return { number: this._info.number,
          numberPresentation: this._info.number ? 'allowed' : 'restricted',
          name: this._info.name, namePresentation: 'allowed' };
      }
      get state() { return this._state; }
      get emergency() { return this._info.emergency; }
      get group() { return this._info.conference ? group : null; }
      answer() { return phone('calls.answer', { id: this._info.id }); }
      hangUp() { return phone('calls.end', { id: this._info.id }); }
      hold() { return phone('calls.swap'); }
      resume() { return phone('calls.swap'); }
      _become(state) {
        if (this._state !== state) {
          this._state = state;
          fire(this, 'statechange', { call: this });
          fire(this, state, { call: this });
        }
      }
    }
    handlers(TelephonyCall.prototype, 'statechange', 'dialing', 'alerting',
      'connected', 'disconnected', 'held', 'incoming', 'error', 'groupchange');
    define(win, 'TelephonyCall', TelephonyCall);

    // A code for the operator, or for the phone itself, rather than a number.
    class MMICall {
      constructor(code) {
        this.number = code;
        this.result = phone('modem.mmi', { code });
      }
    }
    define(win, 'MMICall', MMICall);
    const isCode = number => /^[*#].*#$/.test(number);

    const group = new (class TelephonyCallGroup extends EventTarget {
      constructor() {
        super();
        this.calls = [];
        this.state = '';
      }
      add() { return phone('calls.merge'); }
      remove(call) { return phone('calls.split', { id: call._info.id }); }
      hangUp() { return phone('calls.end.together'); }
      hold() { return phone('calls.swap'); }
      resume() { return phone('calls.swap'); }
    })();
    handlers(Object.getPrototypeOf(group), 'statechange', 'callschanged',
      'connected', 'held', 'groupchange', 'error');

    const isLive = state => /^(dialing|alerting|connected)$/.test(state);
    const telephony = new (class Telephony extends EventTarget {
      constructor() {
        super();
        this.calls = [];
        this.conferenceGroup = group;
        this.defaultServiceId = 0;
        this.ready = Promise.resolve();
      }
      get active() {
        return this.calls.find(call => isLive(call.state)) ||
          (group.state === 'connected' ? group : null);
      }
      get speakerEnabled() { return now.speaker; }
      set speakerEnabled(on) { phone('calls.sound', { speaker: !!on }); }
      get muted() { return now.muted; }
      set muted(on) { phone('calls.sound', { muted: !!on }); }
      dial(number) {
        if (isCode(number)) {
          return Promise.resolve(new MMICall(number));
        }
        return this._call(number, false);
      }
      dialEmergency(number) { return this._call(number, true); }
      _call(number, emergency) {
        return phone('calls.dial', { number, emergency }).then(id =>
          this._seen(id), e => { throw nameOf(e); });
      }
      // The call itself may arrive a moment before or after the answer.
      _seen(id) {
        return new Promise((resolve, reject) => {
          const look = (left = 40) => known.has(id) ? resolve(known.get(id)) :
            left ? win.setTimeout(look, 50, left - 1) :
              reject('NormalCallClearingError');
          look();
        });
      }
      startTone(key) { return phone('calls.tones', { tones: key }); }
      stopTone() {}
      sendTones(tones, pause = 0) {
        return new Promise(done => win.setTimeout(done, pause)).then(() =>
          phone('calls.tones', { tones }));
      }
      ownAudioChannel() { return Promise.resolve(); }
    })();
    handlers(Object.getPrototypeOf(telephony), 'incoming', 'callschanged',
      'remoteheld', 'remoteresumed');
    // The apps pass a rejection on as the name of the error.
    const nameOf = e => (/^\w+/.exec(e && e.message || '') || ['Failure'])[0];
    define(nav, 'mozTelephony', telephony);

    const follow = first => {
      const before = { calls: telephony.calls, group: group.calls };
      const fresh = [];
      for (const info of now.list) {
        const call = known.get(info.id);
        if (call) {
          const awayHeld = call._info.awayHeld;
          const together = call._info.conference;
          call._info = info;
          call._moved = together !== info.conference;
          if (awayHeld !== info.awayHeld) {
            fire(telephony, info.awayHeld ? 'remoteheld' : 'remoteresumed',
              { call });
          }
        } else {
          known.set(info.id, new TelephonyCall(info));
          fresh.push(known.get(info.id));
        }
      }
      const all = now.list.map(info => known.get(info.id));
      const gone = [...known].filter(([id]) =>
        !now.list.some(info => info.id === id));
      gone.forEach(([id]) => known.delete(id));
      // The same list stays the same object: that is how a change shows.
      const pick = (conference, last) => {
        const next = all.filter(c => c._info.conference === conference);
        return next.length === last.length &&
          next.every((c, i) => c === last[i]) ? last : next;
      };
      telephony.calls = pick(false, before.calls);
      group.calls = pick(true, before.group);
      if (first) {
        group.state = group.calls.length ? group.calls[0]._info.state : '';
        return;
      }
      // First how each one does, then who is there: as the original did.
      gone.forEach(([, call]) => {
        call.disconnectedReason = call._reason || 'NormalCallClearing';
        call._become('disconnected');
      });
      all.forEach(call => call._become(call._info.state));
      all.filter(call => call._moved).forEach(call => {
        call._moved = false;
        fire(call, 'groupchange', { call });
      });
      const state = group.calls.length ? group.calls[0]._info.state : '';
      if (group.calls !== before.group) {
        fire(group, 'callschanged', { call: null });
      }
      if (state !== group.state) {
        group.state = state;
        fire(group, 'statechange', { call: null });
        if (state) {
          fire(group, state, { call: null });
        }
      }
      if (telephony.calls !== before.calls || gone.length ||
          group.calls !== before.group) {
        fresh.filter(call => call.state === 'incoming').forEach(call =>
          fire(telephony, 'incoming', { call }));
        fire(telephony, 'callschanged',
          { call: fresh[0] || gone.length && gone[0][1] || null });
      }
    };
    follow(true);
    deviceHooks.set('calls', next => {
      now = next || { list: [], speaker: false, muted: false };
      follow(false);
    });
    eventHooks.set('calls', ({ ended, reason }) => {
      const call = known.get(ended);
      if (call) {
        call._reason = reason;
      }
    });
  }

  // ---- Alerts of the authorities ----------------------------------------------------

  if (device('cell') !== undefined) {
    const alerts = new (class MozCellBroadcast extends EventTarget {})();
    handlers(Object.getPrototypeOf(alerts), 'received');
    define(nav, 'mozCellBroadcast', alerts);
    eventHooks.set('cell', ({ message }) =>
      fire(alerts, 'received', { message }));
  }

  // ---- Messages ---------------------------------------------------------------------

  if (device('sms') !== undefined) {
    // Seven bits a letter while all of them are in the phone's old alphabet,
    // where some count twice; sixteen for anything else.
    const PLAIN = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./' +
      '0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿' +
      'abcdefghijklmnopqrstuvwxyzäöñüà';
    const TWICE = '^{}\\[~]|€\f';
    const segments = text => {
      const letters = [...text];
      const plain = letters.every(c => PLAIN.includes(c) || TWICE.includes(c));
      const length = plain ? letters.reduce((sum, c) =>
        sum + (TWICE.includes(c) ? 2 : 1), 0) : text.length;
      const [one, many] = plain ? [160, 153] : [70, 67];
      const size = length > one ? many : one;
      const count = Math.max(Math.ceil(length / size), length ? 1 : 0);
      return { segments: count, charsPerSegment: size,
        charsAvailableInLastSegment: count ? count * size - length : size };
    };
    const onTheirWay = new Map(), ended = new Map();
    const idOf = what => typeof what === 'object' ? what.id : what;

    class MozMobileMessageManager extends EventTarget {
      getSegmentInfoForText(text) {
        return request(Promise.resolve(segments(String(text))));
      }
      send(to, text) {
        // Answers when the message is out, or could not be sent.
        const one = number => request(phone('sms.send', { number, text }).then(
          ({ id }) => new Promise((sent, failed) => {
            const end = (what, why, message) => what === 'sent' ?
              sent(message) :
              failed(Object.assign(new Error(why), { data: message }));
            if (ended.has(id)) {
              end(...ended.get(id));
            } else {
              onTheirWay.set(id, end);
            }
          })));
        return Array.isArray(to) ? to.map(one) : one(to);
      }
      sendMMS() { return refuse('NotSupportedError'); }
      retrieveMMS() { return refuse('NotSupportedError'); }
      getMessage(id) { return request(phone('sms.get', { id })); }
      delete(what) {
        const ids = [].concat(what).map(idOf);
        return request(phone('sms.delete', { ids }).then(gone =>
          Array.isArray(what) ? gone : gone[0]));
      }
      getMessages(filter, reverse) {
        const { startDate, endDate, numbers, delivery, read, threadId } =
          filter || {};
        return new DOMCursor(phone('sms.list', { from: startDate && +startDate,
          to: endDate && +endDate, numbers, delivery, read, threadId,
          reverse: !!reverse }));
      }
      getThreads() { return new DOMCursor(phone('sms.threads')); }
      markMessageRead(id, read) {
        return request(phone('sms.read', { id, read }));
      }
      getSmscAddress() {
        return request(phone('sms.center').then(address =>
          ({ address, typeOfAddress: {} })));
      }
    }
    handlers(MozMobileMessageManager.prototype, 'received', 'retrieving',
      'sending', 'sent', 'failed', 'deliverysuccess', 'deliveryerror',
      'readsuccess', 'readerror', 'deleted');
    const messages = new MozMobileMessageManager();
    define(nav, 'mozMobileMessage', messages);
    eventHooks.set('sms', ({ what, why, messages: list, ids: gone,
        threads }) => {
      if (what === 'sent' || what === 'failed') {
        const [message] = list, end = onTheirWay.get(message.id);
        if (end) {
          onTheirWay.delete(message.id);
          end(what, why, message);
        } else {
          // This news can be faster than the answer to send().
          ended.set(message.id, [what, why, message]);
          setTimeout(() => ended.delete(message.id), 5000);
        }
      }
      if (what === 'deleted') {
        fire(messages, 'deleted', { deletedMessageIds: gone,
          deletedThreadIds: threads });
      } else {
        fire(messages, what, { message: list[0] });
      }
    });
  }
})(window);
