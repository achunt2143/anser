import { settings } from '#kit';
import { cardLock, cardReady, followMobile } from '#kit/mobile.js';
import { wifi } from '#kit/wifi.js';
import { view, type Component } from '@duyojs/duyo';

import { isUpgrade, networkZone, systemPort } from '../system.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';
import './Code.js';
import './Data.js';
import './Done.js';
import './Hello.js';
import './People.js';
import './Place.js';
import './Time.js';
import './Wifi.js';

interface Step {
  /** What the system knows this step by. It waits for some of them: with the radio, with the clock. */
  hash: string;
  kind: string;
  title: string;
  /** Left out where it has nothing to ask. */
  when?: () => boolean;
}

/** For the card's code, which comes in between as soon as the card asks for it. */
const CODE = 'Setup.Code';
const code = (step: Component) => step as Component & { title: string; unlock(): Promise<void> };

export default view(spec, {
  create() {
    this.inherited();
    this.steps = [
      { hash: '#languages', kind: 'Setup.Hello', title: 'Language' },
      { hash: '#data_3g', kind: 'Setup.Data', title: 'Cellular Data', when: () => cardReady() || !!this.unlocked },
      { hash: '#wifi', kind: 'Setup.Wifi', title: 'Select a Network', when: () => !!wifi() },
      { hash: '#date_and_time', kind: 'Setup.Time', title: 'Date & Time', when: () => !this.zone },
      { hash: '#geolocation', kind: 'Setup.Place', title: 'Geolocation' },
      { hash: '#import_contacts', kind: 'Setup.People', title: 'Import Contacts' },
    ] satisfies Step[];
    this.tell = systemPort();
    this.told = new Set<string>();
    this.tell('started');
    // The mobile network tells which time it is here, and nobody has to be asked.
    this.onDestroy(followMobile(() => void networkZone().then((zone) => {
      if (!zone || this.zone === zone || this.destroyed) return;
      this.zone = zone;
      void settings.set({ 'time.timezone': zone });
    })));
    this.show(0);
    // After an update there is nothing to ask. It only says that all went well.
    void isUpgrade().then((upgrade) => upgrade && !this.destroyed && this.end(true));
  },
  /** `at` a step, or `code`, after which it goes on with step `at`. */
  show(at: number, askCode = false) {
    const steps = this.steps as Step[];
    const { kind, title } = askCode ? { kind: CODE, title: '' } : steps[at]!;
    this.at = at;
    this.asksCode = askCode;
    this.$.page.destroyComponents();
    this.step = this.$.page.createComponent({ kind, ...(askCode && { onUnlocked: 'cardUnlocked' }) }, { owner: this as unknown as Component });
    this.$.header.setContent(askCode ? code(this.step).title : title);
    this.$.header.setAction(askCode ? 'back' : '');
    this.$.back.setContent(askCode ? 'Skip' : 'Back');
    this.$.back.setShowing(askCode || at > 0);
    this.$.next.setContent(askCode ? 'OK' : 'Next');
    this.$.done.set('style', `width: ${(100 * (at + 1)) / (steps.length + 1)}%`);
    this.$.progress.setAttributes({ role: 'progressbar', 'aria-label': 'First-time setup', 'aria-valuemin': 1, 'aria-valuemax': steps.length, 'aria-valuenow': at + 1, 'aria-valuetext': `Step ${at + 1} of ${steps.length}` } as never);
  },
  stepsAreDone(steps: Step[]) {
    for (const { hash } of steps) {
      if (!this.told.has(hash)) this.tell({ type: 'step', hash });
      this.told.add(hash);
    }
  },
  forward(to: number) {
    const steps = this.steps as Step[];
    const lock = cardLock();
    // A card can ask for one code after the other.
    if (lock && !this.skipped && lock.type !== this.unlocked) return this.show(to, true);
    while (steps[to] && !(steps[to]!.when?.() ?? true)) to++;
    // Those that were left out are over, too.
    this.stepsAreDone(steps.slice(0, to));
    if (steps[to]) this.show(to);
    else this.end();
  },
  nextTapped() {
    if (this.asksCode) void code(this.step).unlock();
    else this.forward((this.at as number) + 1);
    return true;
  },
  cardUnlocked(_sender: Component, { value }: Record<string, unknown>) {
    this.unlocked = value;
    this.forward(this.at);
    return true;
  },
  backTapped(sender: Component) {
    if (this.asksCode && sender === (this.$.back as unknown)) {
      this.skipped = true;
      this.forward(this.at);
      return true;
    }
    const steps = this.steps as Step[];
    let to = (this.at as number) - 1;
    while (to > 0 && !(steps[to]!.when?.() ?? true)) to--;
    this.skipped = false;
    this.show(Math.max(0, to));
    return true;
  },
  end(upgrade = false) {
    this.stepsAreDone(this.steps as Step[]);
    // From now on the Home button leads out, as well.
    this.tell('done');
    for (const part of [this.$.header, this.$.progress, this.$.page, this.$.bar]) part.setShowing(false);
    this.createComponent({ kind: 'Setup.Done', fit: true, upgrade }, { owner: this as unknown as Component });
  },
} satisfies CodeBehind & Record<string, unknown>);
