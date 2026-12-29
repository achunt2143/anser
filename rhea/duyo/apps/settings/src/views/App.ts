import { dataOf, onActivity, phone, settings, sizeText, answer, storage, type Activity, type Stack } from '#kit';
import { adapter } from '#kit/bluetooth.js';
import { view, type Component } from '@duyojs/duyo';

import { followBattery } from '../battery.js';
import { card, connection, followMobile, operatorName } from '#kit/mobile.js';
import { CODE, LOCK } from '../passcode.js';
import { followWifi, STATES, wifi } from '#kit/wifi.js';
import './About.js';
import './Apns.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';
import './Bars.js';
import './Battery.js';
import './Bluetooth.js';
import './Calls.js';
import './Code.js';
import './Data.js';
import './Developer.js';
import './Display.js';
import './Diverts.js';
import './Downloads.js';
import './Home.js';
import './Hotspot.js';
import './Keyboards.js';
import './Known.js';
import './Language.js';
import './Layouts.js';
import './Legal.js';
import './Safety.js';
import './Lock.js';
import './Messages.js';
import './More.js';
import './Navigation.js';
import './Notifications.js';
import './Operator.js';
import './Privacy.js';
import './Search.js';
import './Sim.js';
import './Sound.js';
import './Storage.js';
import './Time.js';
import './Wifi.js';

/** The pages other apps ask for, by the names Firefox OS gave them. */
const SECTIONS: Record<string, string> = {
  about: 'About', battery: 'Battery', bluetooth: 'Bluetooth', browsingPrivacy: 'Privacy', call: 'Calls', carrier: 'Data', dateTime: 'Time', developer: 'Developer',
  display: 'Display', downloads: 'Downloads', homescreens: 'Home', 'homescreens-list': 'Home', hotspot: 'Hotspot', keyboard: 'Keyboards', languages: 'Language',
  mediaStorage: 'Storage', applicationStorage: 'Storage', messaging: 'Messages', navigation: 'Navigation', notifications: 'Notifications', screenLock: 'Lock',
  search: 'Search', simpin: 'Sim', 'apn-list': 'Apns', 'apn-settings': 'Apns', sound: 'Sound', wifi: 'Wifi',
};

export default view(spec, {
  create() {
    this.inherited();
    onActivity<{ target?: string; section?: string }>((asked) => this.askedFor(asked));
    this.$.nfc.setShowing(!!phone<{ mozNfc?: unknown }>().mozNfc);
    this.states();
  },
  /** What a row says about its page. */
  states() {
    const { language, lock, developer } = this.$;
    this.onDestroy(followWifi(() => this.$.wifi.setDetail(this.wifiText())));
    this.onDestroy(followMobile(() => {
      for (const row of [this.$.calls, this.$.messages, this.$.data, this.$.sim]) row.setShowing(!!connection());
      this.$.data.setDetail(card() ? operatorName() : 'No SIM card');
      void this.simText();
    }));
    const mine = adapter();
    const blue = () => this.$.bluetooth.setDetail(mine?.state === 'enabled' ? 'Turned on' : 'Turned off');
    mine?.addEventListener('attributechanged', blue);
    this.onDestroy(() => mine?.removeEventListener('attributechanged', blue));
    blue();
    this.onDestroy(settings.watch('tethering.wifi.enabled', false, (on) => this.$.hotspot.setDetail(on ? 'Enabled' : '')));
    this.onDestroy(settings.watch('language.current', 'en-US', (name) => language.setDetail(name === 'en-US' ? 'English (US)' : name)));
    let [locked, coded] = [false, false];
    const lockText = () => lock.setDetail(!locked ? 'Disabled' : coded ? 'Enabled with passcode' : 'Enabled with no passcode');
    this.onDestroy(settings.watch(LOCK, false, (on) => ((locked = on), lockText())));
    this.onDestroy(settings.watch(CODE, false, (on) => ((coded = on), lockText())));
    this.onDestroy(settings.watch('developer.menu.enabled', false, (on) => developer.setShowing(on)));
    this.onDestroy(followBattery(({ percent }) => this.$.battery.setDetail(`${percent}%`)));
    answer(storage('sdcard').freeSpace()).then((free) => !this.destroyed && this.$.storage.setDetail(`${sizeText(free)} left`), () => {});
  },
  wifiText(): string {
    if (!wifi()?.enabled) return 'Disabled';
    const { status, network } = wifi()!.connection;
    return status === 'connected' && network ? `Connected to ${network.ssid}` : (STATES[status] ?? '');
  },
  async simText() {
    const lock = card() ? await answer(card()!.getCardLock('pin')).catch(() => null) : null;
    if (!this.destroyed) this.$.sim.setDetail(!card() ? 'No SIM card' : lock?.enabled ? 'Enabled' : 'Disabled');
  },

  // ---- Pages
  pages(): Stack {
    return this.$.pages as unknown as Stack;
  },
  rowTapped(sender: Component) {
    this.open(dataOf<string>(sender));
    return true;
  },
  /** A page asks for one that belongs to it. `then` is for what was to happen after it is done. */
  pageAsked(_sender: Component, event: Record<string, unknown>) {
    const { page, purpose, then } = event as { page: string; purpose?: string; then?: () => void };
    this.afterwards = then;
    this.open(page, { ...(purpose && { purpose, onDone: 'codeDone' }) });
    return true;
  },
  open(page: string, more: object = {}, slide = true) {
    // Whoever taps twice wants one page.
    if (this.pages().pages.at(-1)?.children[0]?.kind === `Settings.${page}`) return;
    this.pages().push({ kind: `Settings.${page}`, ...more }, this as unknown as Component, slide);
  },
  codeDone() {
    const then = this.afterwards as (() => void) | undefined;
    this.afterwards = undefined;
    then?.();
    return true;
  },

  // ---- Another app's way here
  askedFor(asked: Activity<{ section?: string }>) {
    const page = SECTIONS[asked.source.data.section ?? ''];
    if (!page) return;
    this.asked = asked;
    this.pages().clear();
    this.open(page, { onClosed: 'askedClosed' }, false);
  },
  /** Back is back in the app that asked. */
  askedClosed() {
    const asked = this.asked as Activity | undefined;
    this.asked = undefined;
    asked?.postResult(null);
    return !!asked;
  },
} satisfies CodeBehind & Record<string, unknown>);
