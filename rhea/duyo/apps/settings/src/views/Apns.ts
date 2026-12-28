import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import { currentApn, knownApns, useApn, type Apn } from '#kit/mobile.js';
import spec from './Apns.view.json';
import type { CodeBehind } from './Apns.view.gen.js';

/** The access points somebody has typed in. */
const OWN = 'rhea.apns';
/** The one that fits the card: the phone knows it. */
const AUTOMATIC = 'automatic';
const same = (a: Apn, b: Apn) => a.apn === b.apn && (a.user ?? '') === (b.user ?? '') && (a.password ?? '') === (b.password ?? '');

export default view(spec, {
  create() {
    this.inherited();
    void this.show();
  },
  async show() {
    const [known, own, now] = [await knownApns(), await settings.get<Apn[]>(OWN, []), await currentApn()];
    if (this.destroyed) return;
    // The list of all operators names some of them more than once.
    const all = [...known, ...own, ...(now ? [now] : [])].filter((one, at, every) => every.findIndex((other) => same(one, other)) === at);
    this.all = all;
    this.$.none.setShowing(!all.length);
    this.$.list.setOptions([{ value: AUTOMATIC, label: 'Automatic' }, ...all.map(({ apn, carrier }, at) => ({ value: String(at), label: carrier ? `${carrier} (${apn})` : apn }))]);
    this.$.list.setValue(now ? String(all.findIndex((one) => same(one, now))) : AUTOMATIC);
  },
  chosen() {
    void useApn(this.$.list.value === AUTOMATIC ? null : (this.all as Apn[])[Number(this.$.list.value)]!);
    return true;
  },
  addTapped() {
    for (const field of [this.$.apn, this.$.user, this.$.password]) field.setValue('');
    this.$.editor.setOpen(true);
    return true;
  },
  async added() {
    const apn: Apn = { apn: this.$.apn.value.trim(), types: ['default'] };
    if (!apn.apn) return this.$.toast.say('The access point’s name is missing.');
    if (this.$.user.value) apn.user = this.$.user.value;
    if (this.$.password.value) apn.password = this.$.password.value;
    this.$.editor.setOpen(false);
    await settings.set({ [OWN]: [...(await settings.get<Apn[]>(OWN, [])), apn] });
    await useApn(apn);
    await this.show();
  },
} satisfies CodeBehind & Record<string, unknown>);
