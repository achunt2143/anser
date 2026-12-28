import { answer } from '#kit';
import { view } from '@duyojs/duyo';

import { card, followMobile, triesText, type PinTrouble } from '#kit/mobile.js';
import spec from './Sim.view.json';
import type { CodeBehind } from './Sim.view.gen.js';

const isPin = (text: string) => /^\d{4,8}$/.test(text);

export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(followMobile(() => void this.show()));
  },
  async show() {
    const lock = card() ? await answer(card()!.getCardLock('pin')).catch(() => null) : null;
    if (this.destroyed) return;
    this.$.on.setDisabled(!lock);
    this.$.on.setDetail(lock ? '' : 'No SIM card');
    this.$.on.setValue(!!lock?.enabled);
    this.$.change.setShowing(!!lock?.enabled);
  },
  onChanged() {
    this.$.pin.setValue('');
    this.$.enter.setOpen(true);
    return true;
  },
  enterCancelled() {
    this.$.enter.setOpen(false);
    void this.show();
    return true;
  },
  async entered() {
    const pin = this.$.pin.value;
    if (!isPin(pin)) return this.$.toast.say('A PIN has 4 to 8 digits.');
    this.$.enter.setOpen(false);
    await answer(card()!.setCardLock({ lockType: 'pin', pin, enabled: this.$.on.value })).catch((trouble: PinTrouble) => !this.destroyed && this.$.toast.say(triesText(trouble)));
    if (!this.destroyed) await this.show();
  },
  changeTapped() {
    for (const field of [this.$.now, this.$.next, this.$.again]) field.setValue('');
    this.$.new.setOpen(true);
    return true;
  },
  async changed() {
    const [pin, newPin, again] = [this.$.now.value, this.$.next.value, this.$.again.value];
    if (![pin, newPin].every(isPin)) return this.$.toast.say('A PIN has 4 to 8 digits.');
    if (newPin !== again) return this.$.toast.say('The new PINs don’t match.');
    this.$.new.setOpen(false);
    await answer(card()!.setCardLock({ lockType: 'pin', pin, newPin })).then(
      () => this.$.toast.say('SIM PIN changed successfully'),
      (trouble: PinTrouble) => !this.destroyed && this.$.toast.say(triesText(trouble)),
    );
  },
} satisfies CodeBehind & Record<string, unknown>);
