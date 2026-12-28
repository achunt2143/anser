import { onActivity, onMessage, onShown, stayAwake, type Stack } from '#kit';
import { call, CallTrouble, telephony } from '#kit/calls/calling.js';
import { carAsks, followCalls, headsetAsks, lines } from '#kit/calls/running.js';
import { busyTone } from '#kit/calls/tones.js';
import { view, type Component } from '@duyojs/duyo';

import '../../contacts/views/App.js';
import { addCall, lastDialled, type Ended } from '../log.js';
import { closeMissed, tellMissed } from '../missed.js';
import { isVoicemail, voicemailNumber } from '../voicemail.js';
import './Details.js';
import './Keypad.js';
import './Log.js';
import './Network.js';
import type { Ussd } from './Network.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';

const LOG = 0;
const PEOPLE = 1;
const KEYS = 2;

/** The keys, the call log and the people; and what the phone wants of its dialer while other apps are in front. */
export default view(spec, {
  create() {
    this.inherited();
    this.calls = null as Window | null;
    this.onDestroy(followCalls(() => this.showCalls(), () => {}));
    this.onDestroy(onShown((shown) => shown && this.seen()));
    onMessage('telephony-new-call', () => this.showCalls());
    onMessage<Ended>('telephony-call-ended', (ended) => void this.callEnded(ended));
    onMessage<Ussd>('ussd-received', (said) => void (this.$.network as unknown as { came(said: Ussd): void }).came(said));
    onMessage<string>('headset-button', headsetAsks);
    onMessage<{ command: string }>('bluetooth-dialer-command', ({ command }) => void this.carAsked(command));
    onMessage<{ clicked?: boolean }>('notification', ({ clicked }) => clicked && this.showLog(1));
    onActivity<{ number?: string }>((asked) => {
      this.$.keypad.setNumber(asked.source.data.number ?? '');
      this.go(KEYS);
    });
    this.seen();
  },

  // ---- The three pages
  tabChosen(_sender: Component, event: Record<string, unknown>) {
    this.go(Number(event['value']));
    return true;
  },
  go(tab: number) {
    this.pages().clear();
    this.$.tabs.setSelected(tab);
    this.$.log.setShowing(tab === LOG);
    this.$.keypad.setShowing(tab === KEYS);
    // Contacts is made when it is wanted: a phone may know a thousand people.
    if (tab === PEOPLE && !this.$.people.children.length) this.$.people.createComponent({ kind: 'Contacts.App', inside: true, fit: true }, { owner: this as unknown as Component });
    this.$.people.setShowing(tab === PEOPLE);
    this.seen();
  },
  seen() {
    if (document.visibilityState !== 'visible') return;
    if (this.$.tabs.selected === LOG) {
      void this.log().refresh();
      void closeMissed();
    } else if (this.$.tabs.selected === KEYS) void (this.$.keypad as unknown as { refresh(): Promise<void> }).refresh();
  },
  log() {
    return this.$.log as unknown as { refresh(): Promise<void>; open(which: number): void };
  },
  showLog(which: number) {
    this.log().open(which);
    this.go(LOG);
  },
  pages(): Stack {
    return this.$.pages as unknown as Stack;
  },
  infoWanted(_sender: Component, event: Record<string, unknown>) {
    this.pages().push({ kind: 'Phone.Details', group: event['value'], onCall: 'callWanted' }, this as unknown as Component);
    return true;
  },
  keysWanted() {
    this.go(KEYS);
    return true;
  },

  // ---- Calling
  callWanted(_sender: Component, event: Record<string, unknown>) {
    void this.call(String(event['value']));
    return true;
  },
  async call(number: string) {
    // A second tap while the first is on its way is not a second call.
    if (this.dialling) return;
    this.dialling = true;
    try {
      const { call: made, code } = await call(number, (trouble) => this.tell(trouble));
      if (code) void (this.$.network as unknown as { wait(result: Promise<unknown>): Promise<void> }).wait(code);
      if (made || code) this.$.keypad.setNumber('');
    } catch (error) {
      if (!(error instanceof CallTrouble)) throw error;
      this.tell(error);
    } finally {
      this.dialling = false;
    }
  },
  tell(trouble: CallTrouble) {
    if (this.destroyed) return;
    if (trouble.title === 'Number is busy') busyTone();
    this.$.trouble.set('title', trouble.title);
    this.$.trouble.setContent(trouble.message);
    this.$.trouble.setOpen(true);
  },
  troubleSeen() {
    this.$.trouble.setOpen(false);
    return true;
  },
  voicemailWanted() {
    void voicemailNumber().then((number) => (number ? this.call(number) : this.tell(new CallTrouble('Voicemail', 'There is no voicemail number. It can be set in Settings, under Call settings.'))));
    return true;
  },
  /** The call button without a number brings back the last one. */
  lastWanted() {
    void lastDialled().then((number) => number && !this.$.keypad.number && this.$.keypad.setNumber(number));
    return true;
  },

  // ---- What goes on, in front or not
  /** The window of the calls: a page of its own, which the system shows over everything, the lock screen too. */
  showCalls() {
    const open = this.calls as Window | null;
    if (!lines().length || this.opening || (open && !open.closed)) return;
    // While a window opens, the engine already delivers what comes next, such as the message of the same call.
    this.opening = true;
    this.calls = window.open('/dialer/oncall.html', '_blank', 'attention');
    this.opening = false;
  },
  async callEnded(ended: Ended) {
    const sleep = stayAwake('cpu', 30_000);
    try {
      await addCall(ended, await isVoicemail(ended.number));
      void this.log().refresh();
      if (ended.direction === 'incoming' && !Number(ended.duration) && !ended.hangUpLocal) await tellMissed(ended.number, () => this.showLog(1));
    } finally {
      sleep();
    }
  },
  async carAsked(command: string) {
    // `ATD>2` is the second to last number that was called, `BLDN` the last one.
    const back = command === 'BLDN' ? 1 : command.startsWith('ATD>') ? Number(command.slice(4)) : 0;
    if (back) {
      const number = await lastDialled(back);
      if (number) await this.call(number);
    } else if (command.startsWith('ATD')) await this.call(command.slice(3).replace(/;$/, ''));
    else carAsks(command, (key) => void telephony()?.sendTones(key, 0, null, 0));
  },
} satisfies CodeBehind & Record<string, unknown>);
