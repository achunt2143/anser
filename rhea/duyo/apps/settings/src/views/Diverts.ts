import { dataOf } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { divert, divertedTo, DIVERTS } from '#kit/mobile.js';
import spec from './Diverts.view.json';
import type { CodeBehind } from './Diverts.view.gen.js';

type Divert = (typeof DIVERTS)[number];

export default view(spec, {
  create() {
    this.inherited();
    this.numbers = new Map<number, string>();
    void this.ask();
  },
  /** One after the other: the network answers slowly, and one question at a time. */
  async ask() {
    for (const { reason } of DIVERTS) {
      const number = await divertedTo(reason).catch(() => null);
      if (this.destroyed) return;
      if (number !== null) (this.numbers as Map<number, string>).set(reason, number);
    }
    this.$.asking.setShowing(!(this.numbers as Map<number, string>).size);
    this.$.asking.setContent('The network does not tell. Try again later.');
    this.show();
  },
  show() {
    const numbers = this.numbers as Map<number, string>;
    this.$.rows.destroyComponents();
    for (const one of DIVERTS) {
      if (!numbers.has(one.reason)) continue;
      const number = numbers.get(one.reason);
      this.$.rows.createComponent({ kind: 'Kit.Item', content: one.label, detail: number ? `Voice calls to ${number}` : 'Disabled', chevron: true, data: one, ontap: 'tapped' }, { owner: this as unknown as Component });
    }
  },
  tapped(sender: Component) {
    const one = dataOf<Divert>(sender);
    const number = (this.numbers as Map<number, string>).get(one.reason) ?? '';
    this.chosen = one;
    this.$.dialog.setTitle(one.label);
    this.$.number.setLabel(one.detail);
    this.$.number.setValue(number);
    this.$.forward.setValue(!!number);
    this.$.number.setDisabled(!number);
    this.$.dialog.setOpen(true);
    return true;
  },
  forwardChanged() {
    this.$.number.setDisabled(!this.$.forward.value);
    return true;
  },
  async confirmed() {
    const number = this.$.forward.value ? this.$.number.value.replace(/[\s().-]/g, '') : '';
    if (this.$.forward.value && !/^\+?\d{2,}$/.test(number)) return this.$.toast.say('This phone number is invalid.');
    this.$.dialog.setOpen(false);
    const { reason } = this.chosen as Divert;
    try {
      await divert(reason, number);
      (this.numbers as Map<number, string>).set(reason, number);
      this.$.toast.say('Operation successfully set.');
    } catch {
      this.$.toast.say('The network did not take the change. Try again.');
    }
    if (!this.destroyed) this.show();
  },
} satisfies CodeBehind & Record<string, unknown>);
