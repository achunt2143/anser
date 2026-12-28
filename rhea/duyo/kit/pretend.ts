/**
 * A phone for an ordinary browser and for the tests: the parts of Anser's interfaces (rhea/compat) that the apps use,
 * kept in memory. It is no model of the system, only enough of one for an app to run.
 */

type Handler = (message: unknown) => void;

function request<T>(promise: Promise<T>) {
  const target = new EventTarget() as EventTarget & Record<string, unknown>;
  const settled = promise.then(
    (result) => {
      target['result'] = result;
      target.dispatchEvent(new Event('success'));
      (target['onsuccess'] as Handler | null)?.({ target });
      return result;
    },
    (error: unknown) => {
      target['error'] = error;
      target.dispatchEvent(new Event('error'));
      (target['onerror'] as Handler | null)?.({ target });
      throw error;
    },
  );
  settled.catch(() => {});
  return Object.assign(target, { onsuccess: null, onerror: null, then: settled.then.bind(settled), catch: settled.catch.bind(settled) });
}

export type PretendContact = Record<string, unknown> & { id: string };

export interface PretendMessage {
  id: number;
  threadId: number;
  type: 'sms';
  delivery: string;
  deliveryStatus: string;
  sender: string;
  receiver: string;
  body: string;
  messageClass: string;
  timestamp: number;
  sentTimestamp: number;
  deliveryTimestamp: number;
  read: boolean;
}

/** Hands out one after the other, as the phone does for messages. */
function cursor<T>(list: T[]) {
  const waiting = [...list];
  const one = { result: null as T | null, error: null, onsuccess: null as (() => void) | null, onerror: null, continue: () => void Promise.resolve().then(next) };
  const next = () => {
    one.result = waiting.shift() ?? null;
    one.onsuccess?.();
  };
  one.continue();
  return one;
}

/** A call that goes on until `hang` or `end()`. */
/** A call whose other side the test plays: `call.to('connected')`. What the user does to it happens at once. */
export function pretendCall(number: string, state = 'dialing') {
  const call = Object.assign(new EventTarget(), {
    id: { number },
    secondId: null as { number: string } | null,
    state,
    serviceId: 0,
    disconnectedReason: null as string | null,
    to(next: string, reason: string | null = null) {
      call.state = next;
      call.disconnectedReason = reason;
      for (const type of ['statechange', next]) call.dispatchEvent(Object.assign(new Event(type), { call }));
    },
    answer: () => Promise.resolve(call.to('connected')),
    hangUp: () => Promise.resolve(call.to('disconnected', 'NormalCallClearing')),
    hold: () => Promise.resolve(call.to('held')),
    resume: () => Promise.resolve(call.to('connected')),
  });
  return call;
}
export type PretendCall = ReturnType<typeof pretendCall>;

/** The calls of a phone, as its modem does them: one is spoken with, others wait, and some may be put together. */
function pretendTelephony(dial: (number: string) => Promise<unknown>) {
  const group = Object.assign(new EventTarget(), {
    calls: [] as PretendCall[],
    state: '',
    add: () => Promise.resolve(put([], [...group.calls, ...line.calls], 'connected')),
    remove: (call: PretendCall) => Promise.resolve(put([...line.calls, call], group.calls.filter((one) => one !== call), 'held')),
    hangUp: () => Promise.resolve([...group.calls].forEach((call) => void call.hangUp())),
    hold: swap,
    resume: swap,
  });
  const line = Object.assign(new EventTarget(), {
    calls: [] as PretendCall[],
    conferenceGroup: group,
    muted: false,
    speakerEnabled: false,
    /** Tones that went to the other side. */
    tones: '',
    dial,
    dialEmergency: dial,
    sendTones: (tones: string) => Promise.resolve(void (line.tones += tones)),
    startTone: (key: string) => void (line.tones += key),
    stopTone: () => {},
    /** One more call, made or coming in. */
    begin(call: PretendCall) {
      const holds = call.hold;
      const answers = call.answer;
      // The network holds the one that is spoken with when another begins, and changes them over.
      call.answer = () => (others(call).filter(({ state }) => state === 'connected').forEach((one) => one.to('held')), answers());
      call.hold = () => (others(call).some(({ state }) => state === 'held') ? swap() : holds());
      const becomes = call.to;
      // As on the phone: who is gone is not in the lists any more when it is told.
      call.to = (next, reason) => {
        if (next !== 'disconnected') return becomes(next, reason);
        const [calls, together] = [line.calls, group.calls].map((some) => some.filter((one) => one !== call)) as [PretendCall[], PretendCall[]];
        line.calls = calls;
        group.calls = together;
        becomes(next, reason);
        put(line.calls, group.calls, group.state);
      };
      if (call.state === 'dialing') line.calls.filter(({ state }) => state === 'connected').forEach((one) => one.to('held'));
      put([...line.calls, call], group.calls, call.state === 'dialing' ? 'held' : group.state);
      return call;
    },
  });
  const others = (call: PretendCall) => line.calls.filter((one) => one !== call);
  const tell = (target: EventTarget, type: string) => void target.dispatchEvent(new Event(type));
  function put(calls: PretendCall[], together: PretendCall[], state: string) {
    line.calls = calls;
    // One alone is no conference.
    if (together.length === 1) {
      line.calls = [...calls, ...together];
      together = [];
    }
    group.calls = together;
    group.state = together.length ? state : '';
    if (together.length) for (const call of together) call.state = state;
    tell(group, 'callschanged');
    tell(line, 'callschanged');
  }
  function swap(): Promise<void> {
    const turned: Record<string, string> = { connected: 'held', held: 'connected' };
    if (group.calls.length) group.state = turned[group.state] ?? group.state;
    for (const call of line.calls) if (turned[call.state]) call.to(turned[call.state]!);
    tell(group, 'statechange');
    return Promise.resolve();
  }
  return Object.defineProperty(line, 'active', { get: () => line.calls.find(({ state }) => ['dialing', 'alerting', 'connected'].includes(state)) ?? (group.state === 'connected' ? group : null) });
}
export type PretendTelephony = ReturnType<typeof pretendTelephony>;

/** One end of a link to another app: what was sent there, and what it says. */
export const pretendPort = () => ({
  sent: [] as unknown[],
  onmessage: null as ((event: { data: unknown }) => void) | null,
  postMessage(message: unknown) {
    this.sent.push(message);
  },
  say(data: unknown) {
    this.onmessage?.({ data });
  },
});

/** Which files are of a kind, by their ending, as the phone tells them apart. */
const KINDS: Record<string, RegExp> = {
  pictures: /\.(jpe?g|png|gif|bmp|webp|avif)$/i,
  videos: /\.(3gpp?|mp4|m4v|webm|ogv|mkv|mov)$/i,
  music: /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|amr)$/i,
};
/** When a file without a date of its own was seen first. */
const seen = new WeakMap<Blob, number>();

function pretendStorage(all: Map<string, Blob>, kind: string, changed: (path: string, reason: string) => void) {
  const file = (name: string) => {
    const blob = all.get(name)!;
    if (!seen.has(blob)) seen.set(blob, blob instanceof File ? blob.lastModified : Date.now());
    return new File([blob], name, { type: blob.type, lastModified: seen.get(blob) });
  };
  const known = (name: string) => (all.has(name) ? Promise.resolve() : Promise.reject(new DOMException('No such file', 'NotFoundError')));
  return Object.assign(new EventTarget(), {
    get: (name: string) => request(known(name).then(() => file(name))),
    addNamed: (blob: Blob, name: string) => {
      if (all.has(name)) return request(Promise.reject(new DOMException('It is there', 'NoModificationAllowedError')));
      all.set(name, blob);
      return request(Promise.resolve().then(() => (changed(name, 'created'), name)));
    },
    delete: (name: string) => request(known(name).then(() => (all.delete(name), changed(name, 'deleted')))),
    freeSpace: () => request(Promise.resolve(2 ** 33)),
    enumerate: (folder = '') => {
      const names = [...all.keys()].filter((name) => name.startsWith(folder && `${folder}/`) && (KINDS[kind]?.test(name) ?? true)).sort();
      const cursor = { result: null as File | null, error: null, onsuccess: null as Handler | null, onerror: null, continue: () => void Promise.resolve().then(next) };
      const next = () => {
        const name = names.shift();
        cursor.result = name === undefined ? null : file(name);
        cursor.onsuccess?.({ target: cursor });
      };
      cursor.continue();
      return cursor;
    },
  });
}

export interface PretendPhone {
  settings: Record<string, unknown>;
  alarms: Map<number, { date: Date; data: unknown }>;
  stores: Map<string, Map<number | string, unknown>>;
  /** By their whole path, such as `music/song.ogg`. */
  files: Map<string, Blob>;
  contacts: Map<string, PretendContact>;
  messages: PretendMessage[];
  /** What comes of sending: `sent`, or the reason why not. */
  answerMessage: (number: string, text: string) => string;
  /** A message comes from somebody. */
  receive(sender: string, body: string, more?: Partial<PretendMessage>): PretendMessage;
  /** Numbers that were called, and what comes of a call: a call, a code's answer, or an Error. */
  dialled: string[];
  answerCall: (number: string) => unknown;
  /** The calls that go on. */
  line: PretendTelephony;
  /** Somebody calls. */
  ring(number: string): PretendCall;
  /** What was asked of other apps, and what they answer: a value, or an Error. */
  activities: Array<{ name: string; data: unknown }>;
  answerActivity: (name: string, data: unknown) => unknown;
  /** Links to other apps, by what they are for. */
  ports: Record<string, ReturnType<typeof pretendPort>>;
  /** Wake locks that are held now. */
  awake: string[];
  /** Delivers a message of the system, as it comes to a running app. */
  send(name: string, message: unknown): void;
  setSetting(name: string, value: unknown): void;
}

export function pretendPhone(settings: Record<string, unknown> = {}): PretendPhone {
  const handlers = new Map<string, Handler>();
  const waiting = new Map<string, unknown[]>();
  const observers = new Map<string, Set<Handler>>();
  const storages = new Map<string, ReturnType<typeof pretendStorage>>();
  const dataStores = new Map<string, EventTarget>();
  let lastAlarm = 0;
  let lastContact = 0;
  const tellContact = (contactID: string, reason: string) =>
    void (navigator as unknown as { mozContacts: EventTarget }).mozContacts.dispatchEvent(Object.assign(new Event('contactchange'), { contactID, reason }));
  let lastMessage = 0;
  const threadOf = (number: string) => {
    const tail = number.replace(/\D/g, '').slice(-7) || number;
    const known = pretend.messages.find((message) => (`${message.sender}${message.receiver}`.replace(/\D/g, '').slice(-7) || `${message.sender}${message.receiver}`) === tail);
    return known?.threadId ?? Math.max(0, ...pretend.messages.map(({ threadId }) => threadId)) + 1;
  };
  const newMessage = (number: string, body: string): PretendMessage => ({
    id: (lastMessage = Math.max(lastMessage, ...pretend.messages.map(({ id }) => id)) + 1),
    threadId: threadOf(number),
    type: 'sms',
    delivery: 'sending',
    deliveryStatus: 'not-applicable',
    sender: '',
    receiver: number,
    body,
    messageClass: 'normal',
    timestamp: Date.now(),
    sentTimestamp: 0,
    deliveryTimestamp: 0,
    read: true,
  });
  const tellMessage = (type: string, more: object) => void (navigator as unknown as { mozMobileMessage: EventTarget }).mozMobileMessage.dispatchEvent(Object.assign(new Event(type), more));
  const dial = (number: string) => {
    pretend.dialled.push(number);
    const result = pretend.answerCall(number);
    if (result instanceof EventTarget) pretend.line.begin(result as PretendCall);
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
  };

  const pretend: PretendPhone = {
    settings: { 'audio.volume.alarm': 10, ...settings },
    alarms: new Map(),
    stores: new Map(),
    files: new Map(),
    contacts: new Map(),
    messages: [],
    answerMessage: () => 'sent',
    receive(sender, body, more = {}) {
      const message = { ...newMessage(sender, body), sender, receiver: '', delivery: 'received', deliveryStatus: 'success', read: false, ...more };
      pretend.messages.push(message);
      tellMessage('received', { message: { ...message } });
      pretend.send('sms-received', { ...message });
      return message;
    },
    dialled: [],
    answerCall: (number) => pretendCall(number),
    line: pretendTelephony((number) => dial(number)),
    ring: (number) => pretend.line.begin(pretendCall(number, 'incoming')),
    activities: [],
    answerActivity: () => new Error('NO_PROVIDER'),
    ports: {},
    awake: [],
    send(name, message) {
      const handler = handlers.get(name);
      if (handler) handler(message);
      else waiting.set(name, [...(waiting.get(name) ?? []), message]);
    },
    setSetting(settingName, settingValue) {
      pretend.settings[settingName] = settingValue;
      for (const heard of observers.get(settingName) ?? []) heard({ settingName, settingValue });
    },
  };

  const values = {
    mozSettings: {
      createLock: () => ({
        get: (name: string) => request(Promise.resolve({ [name]: pretend.settings[name] })),
        set: (changes: Record<string, unknown>) => {
          for (const [name, value] of Object.entries(changes)) pretend.setSetting(name, value);
          return request(Promise.resolve());
        },
      }),
      addObserver: (name: string, heard: Handler) => void observers.set(name, (observers.get(name) ?? new Set()).add(heard)),
      removeObserver: (name: string, heard: Handler) => void observers.get(name)?.delete(heard),
    },
    mozAlarms: {
      add: (date: Date, _zone: string, data: unknown) => {
        const id = ++lastAlarm;
        pretend.alarms.set(id, { date, data });
        const check = () => {
          const left = date.getTime() - Date.now();
          if (!pretend.alarms.has(id)) return;
          if (left > 0) return void setTimeout(check, Math.min(left, 2 ** 31 - 1));
          pretend.alarms.delete(id);
          pretend.send('alarm', { id, date, data });
        };
        check();
        return request(Promise.resolve(id));
      },
      remove: (id: number) => void pretend.alarms.delete(id),
      getAll: () => request(Promise.resolve([...pretend.alarms].map(([id, alarm]) => ({ id, ...alarm })))),
    },
    mozHour12: true,
    mozAudioChannelManager: Object.assign(new EventTarget(), { volumeControlChannel: 'normal', headphones: false }),
    mozSetMessageHandler: (name: string, handler: Handler | null) => {
      if (!handler) return void handlers.delete(name);
      handlers.set(name, handler);
      const kept = waiting.get(name) ?? [];
      waiting.delete(name);
      for (const message of kept) void Promise.resolve().then(() => handler(message));
    },
    mozHasPendingMessage: (name: string) => (waiting.get(name)?.length ?? 0) > 0,
    mozApps: { getSelf: () => request(Promise.resolve({ launch: () => {}, connect: (name: string) => Promise.resolve([(pretend.ports[name] ??= pretendPort())]) })) },
    getDataStores: (name: string) => {
      const known = dataStores.get(name);
      if (known) return Promise.resolve([known]);
      const kept = () => pretend.stores.get(name) ?? pretend.stores.set(name, new Map()).get(name)!;
      const tell = (operation: string, id: number | string | null) => void store.dispatchEvent(Object.assign(new Event('change'), { id, operation }));
      const put = (value: unknown, id: number | string = kept().size + 1) => {
        const operation = kept().has(id) ? 'updated' : 'added';
        kept().set(id, value);
        tell(operation, id);
        return Promise.resolve(id);
      };
      const store = Object.assign(new EventTarget(), {
        name,
        owner: 'pretend',
        get: (id: number | string) => Promise.resolve(kept().get(id)),
        put,
        add: put,
        remove: (id: number | string) => {
          const there = kept().delete(id);
          if (there) tell('removed', id);
          return Promise.resolve(there);
        },
        clear: () => (kept().clear(), tell('cleared', null), Promise.resolve()),
        getLength: () => Promise.resolve(kept().size),
        sync: () => {
          const rows = [...kept()].map(([id, data]) => ({ operation: 'add', id, data }));
          return { next: () => Promise.resolve(rows.shift() ?? { operation: 'done' }) };
        },
      });
      dataStores.set(name, store);
      return Promise.resolve([store]);
    },
    getDeviceStorage: (kind: string) => {
      const known = storages.get(kind) ?? pretendStorage(pretend.files, kind, (path, reason) => {
        for (const one of storages.values()) one.dispatchEvent(Object.assign(new Event('change'), { path, reason }));
      });
      storages.set(kind, known);
      return known;
    },
    mozContacts: Object.assign(new EventTarget(), {
      find: ({ filterBy, filterValue }: { filterBy?: string[]; filterValue?: string }) =>
        request(Promise.resolve([...pretend.contacts.values()].filter(({ id }) => !filterBy?.includes('id') || id === filterValue).map((one) => ({ ...one })))),
      save: (contact: Record<string, unknown>) => {
        const reason = contact['id'] ? 'update' : 'create';
        contact['id'] ||= `contact-${++lastContact}`;
        contact['updated'] = new Date();
        pretend.contacts.set(contact['id'] as string, { ...contact } as PretendContact);
        return request(Promise.resolve().then(() => tellContact(contact['id'] as string, reason)));
      },
      remove: ({ id }: { id: string }) => (pretend.contacts.delete(id), request(Promise.resolve().then(() => tellContact(id, 'remove')))),
    }),
    mozMobileMessage: Object.assign(new EventTarget(), {
      getThreads: () => {
        const threads = new Map<number, PretendMessage[]>();
        for (const message of pretend.messages) threads.set(message.threadId, [...(threads.get(message.threadId) ?? []), message]);
        return cursor([...threads].map(([id, list]) => ({ id, body: list.at(-1)!.body, unreadCount: list.filter(({ read }) => !read).length, participants: [list[0]!.sender || list[0]!.receiver], timestamp: list.at(-1)!.timestamp })));
      },
      getMessages: ({ threadId }: { threadId?: number }) => cursor(pretend.messages.filter((one) => threadId === undefined || one.threadId === threadId).map((one) => ({ ...one }))),
      getMessage: (id: number) => {
        const message = pretend.messages.find((one) => one.id === id);
        return request(message ? Promise.resolve({ ...message }) : Promise.reject(new Error('NotFoundError')));
      },
      markMessageRead: (id: number, read: boolean) => {
        for (const message of pretend.messages) if (message.id === id) message.read = read;
        return request(Promise.resolve(read));
      },
      delete: (ids: number[]) => {
        pretend.messages = pretend.messages.filter(({ id }) => !ids.includes(id));
        return request(Promise.resolve().then(() => (tellMessage('deleted', { deletedMessageIds: ids }), ids.map(() => true))));
      },
      getSegmentInfoForText: (text: string) => request(Promise.resolve({ segments: Math.ceil(text.length / 160), charsPerSegment: 160, charsAvailableInLastSegment: 160 - (text.length % 160 || 160) })),
      send: (number: string, text: string) => {
        const message = newMessage(number, text);
        pretend.messages.push(message);
        return request(
          Promise.resolve().then(async () => {
            tellMessage('sending', { message: { ...message } });
            await new Promise((resolve) => setTimeout(resolve, 20));
            const why = pretend.answerMessage(number, text);
            Object.assign(message, why === 'sent' ? { delivery: 'sent', sentTimestamp: Date.now() } : { delivery: 'error', deliveryStatus: 'error' });
            tellMessage(why === 'sent' ? 'sent' : 'failed', { message: { ...message } });
            if (why !== 'sent') throw new Error(why);
            return { ...message };
          }),
        );
      },
    }),
    mozTelephony: pretend.line,
    mozMobileConnections: [Object.assign(new EventTarget(), { iccId: '1', radioState: 'enabled', voice: { connected: true, emergencyCallsOnly: false, state: 'registered', network: { shortName: 'Anser' } } })],
    requestWakeLock: (topic: string) => {
      pretend.awake.push(topic);
      return { unlock: () => void pretend.awake.splice(pretend.awake.indexOf(topic), 1) };
    },
  };
  for (const [name, value] of Object.entries(values)) Object.defineProperty(navigator, name, { value, configurable: true, writable: true });

  Object.assign(window, {
    mozContact: class {
      constructor(fields: object) {
        Object.assign(this, { id: '' }, fields);
      }
    },
    MozActivity: class {
      constructor({ name, data }: { name: string; data: unknown }) {
        pretend.activities.push({ name, data });
        const result = pretend.answerActivity(name, data);
        return request(result instanceof Error ? Promise.reject(result) : Promise.resolve(result));
      }
    },
  });
  return pretend;
}

/** An activity as a page gets it that was opened for one. `answered` is what it gave back. */
export function pretendActivity(name: string, data: Record<string, unknown>) {
  return {
    source: { name, data },
    answered: undefined as unknown,
    // As on the phone: they belong to their activity.
    postResult(value: unknown) {
      this.answered = value;
    },
    postError(reason: string) {
      this.answered = new Error(reason);
    },
  };
}

/** In a browser that is no phone, before the app starts. */
export function pretendWhereNeeded(settings?: Record<string, unknown>): PretendPhone | null {
  if ('mozSettings' in navigator) return null;
  const pretend = pretendPhone(settings);
  Object.assign(window, { pretendPhone: pretend });
  return pretend;
}
