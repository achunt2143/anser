import { answer } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { bar, BARS, connection, isBarred } from '#kit/mobile.js';
import spec from './Bars.view.json';
import type { CodeBehind } from './Bars.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    void this.ask();
  },
  async ask() {
    const now = new Map<number, boolean>();
    for (const { program } of BARS) {
      const barred = await isBarred(program).catch(() => null);
      if (this.destroyed) return;
      if (barred !== null) now.set(program, barred);
    }
    this.$.asking.setShowing(!now.size);
    this.$.asking.setContent('The network does not tell. Try again later.');
    this.$.rows.destroyComponents();
    for (const out of [true, false]) {
      const some = BARS.filter((one) => one.out === out && now.has(one.program));
      if (some.length) this.$.rows.createComponent({ kind: 'rhea.Subheader', content: out ? 'Outgoing Calls' : 'Incoming Calls' });
      for (const { program, label } of some) this.$.rows.createComponent({ kind: 'Kit.Switch', content: label, value: now.get(program), data: program, onChange: 'changed' }, { owner: this as unknown as Component });
    }
  },
  /** The network wants its passcode for each change. */
  changed(sender: Component) {
    this.chosen = sender;
    this.$.code.setValue('');
    this.$.enter.setOpen(true);
    return true;
  },
  enterCancelled() {
    this.$.enter.setOpen(false);
    const row = this.chosen as Component;
    row.set('value', !row.get('value'));
    return true;
  },
  async entered() {
    const row = this.chosen as Component;
    if (!/^\d{4}$/.test(this.$.code.value)) return this.$.toast.say('The passcode has 4 digits.');
    this.$.enter.setOpen(false);
    try {
      await bar(row['data'] as number, !!row.get('value'), this.$.code.value);
      // One of them can change others, such as “All” and “International”.
      await this.ask();
    } catch {
      if (this.destroyed) return;
      row.set('value', !row.get('value'));
      this.$.toast.say('Network or passcode error');
    }
  },
  changeTapped() {
    for (const field of [this.$.now, this.$.next, this.$.again]) field.setValue('');
    this.$.change.setOpen(true);
    return true;
  },
  async changeConfirmed() {
    const [pin, newPin, again] = [this.$.now.value, this.$.next.value, this.$.again.value];
    if (![pin, newPin].every((code) => /^\d{4}$/.test(code))) return this.$.toast.say('The passcode has 4 digits.');
    if (newPin !== again) return this.$.toast.say('Passcode doesn’t match.');
    this.$.change.setOpen(false);
    await answer(connection()!.changeCallBarringPassword({ pin, newPin })).then(
      () => this.$.toast.say('Passcode changed.'),
      () => this.$.toast.say('Passcode is incorrect.'),
    );
  },
} satisfies CodeBehind & Record<string, unknown>);
