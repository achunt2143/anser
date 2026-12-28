import { dataOf, phone, settings } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { CODE, LOCK } from '../passcode.js';
import spec from './Lock.view.json';
import type { CodeBehind } from './Lock.view.gen.js';

interface Finger {
  id: string;
  number: number;
}
interface FingerReader extends EventTarget {
  fingers: Finger[];
  adding: number | null;
  add(): Promise<void>;
  stop(): Promise<void>;
  remove(id: string): Promise<void>;
}
const reader = () => phone<{ rheaFinger?: FingerReader }>().rheaFinger;
/** As many as the reader keeps. */
const MOST = 5;

export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(settings.watch(LOCK, false, (on) => {
      this.$.on.setValue(on);
      this.$.more.setShowing(on);
    }));
    this.onDestroy(settings.watch(CODE, false, (on) => {
      this.$.code.setValue(on);
      this.$.coded.setShowing(on);
    }));
    this.$.fingers.setShowing(!!reader());
    if (!reader()) return;
    const show = () => this.showFingers();
    reader()!.addEventListener('change', show);
    this.onDestroy(() => {
      reader()!.removeEventListener('change', show);
      if (reader()!.adding !== null) void reader()!.stop();
    });
    show();
  },
  /** Asks for the code first where there is one: who only has the phone in hand must not change its lock. */
  after(purpose: 'check' | 'new' | 'change', then: () => void) {
    this.doPage({ page: 'Code', purpose, then });
  },
  onChanged() {
    const on = this.$.on.value;
    if (!on && this.$.code.value) {
      this.$.on.setValue(true);
      this.after('check', () => void settings.set({ [LOCK]: false, [CODE]: false }));
    } else void settings.set({ [LOCK]: on });
    return true;
  },
  codeChanged() {
    const on = this.$.code.value;
    this.$.code.setValue(!on);
    if (on) this.after('new', () => {});
    else this.after('check', () => void settings.set({ [CODE]: false }));
    return true;
  },
  changeTapped() {
    this.after('change', () => this.$.toast.say('Passcode changed.'));
    return true;
  },

  // ---- Fingers
  showFingers() {
    const { fingers, adding } = reader()!;
    this.$.rows.destroyComponents();
    for (const finger of fingers) this.$.rows.createComponent({ kind: 'Kit.Item', content: `Finger ${finger.number}`, data: finger, ontap: 'fingerTapped' }, { owner: this as unknown as Component });
    this.$.adding.setShowing(adding !== null);
    this.$.learned.setValue(adding ?? 0);
    this.$.add.setShowing(adding === null && fingers.length < MOST);
  },
  addTapped() {
    if (this.$.code.value) this.after('check', () => this.learn());
    else this.learn();
    return true;
  },
  learn() {
    reader()!.add().catch((error: Error) => !/AbortError/.test(error.message) && !this.destroyed && this.$.toast.say('The reader did not learn the finger. Try again.'));
  },
  stopTapped() {
    void reader()!.stop();
    return true;
  },
  fingerTapped(sender: Component) {
    this.chosen = dataOf<Finger>(sender);
    this.$.ask.setContent(`Finger ${(this.chosen as Finger).number} will no longer unlock the phone.`);
    this.$.ask.setOpen(true);
    return true;
  },
  deleteConfirmed() {
    this.$.ask.setOpen(false);
    reader()!.remove((this.chosen as Finger).id).catch(() => this.$.toast.say('The reader did not forget the finger. Try again.'));
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
