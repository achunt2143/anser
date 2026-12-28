import { dataStore } from '#kit';
import { telephony, troubleOf } from '#kit/calls/calling.js';
import { followKeySettings, keyDown } from '#kit/calls/tones.js';
import { getContact, labelOf, nameOf } from '#kit/contacts.js';
import { view, type Component } from '@duyojs/duyo';

import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';

/** From the lock screen: emergency numbers, and the people who were chosen for that in Contacts. Nobody else can be called. */
export default view(spec, {
  create() {
    this.inherited();
    this.number = '';
    this.at = null as number | null;
    this.numbers = [] as Array<{ value: string; label: string }>;
    this.onDestroy(followKeySettings());
    this.onDestroy(() => (this.quiet as (() => void) | undefined)?.());
    void this.findPeople().catch(() => {});
  },
  async findPeople() {
    const ids = ((await (await dataStore('ice_contacts'))?.get('ICE_CONTACTS')) ?? []) as string[];
    const some = await Promise.all(ids.map((id) => getContact(id).catch(() => null)));
    if (this.destroyed) return;
    const numbers = (this.numbers = some.flatMap((contact) => (contact?.tel ?? []).map(({ value, type }) => ({ value, label: `${nameOf(contact!)}, ${labelOf(type?.[0] || 'other')}, ${value}` }))));
    this.$.choose.setOptions(numbers);
    this.$.people.setShowing(numbers.length > 0);
  },

  // ---- The number
  write(number: string, at: number | null) {
    this.number = number;
    this.at = at !== null && at < number.length ? at : null;
    this.$.shown.set('number', number);
    this.$.shown.set('at', this.at);
    this.$.back.setAttributes({ 'data-off': number ? undefined : '' });
  },
  type(text: string, gone = 0) {
    const number = String(this.number);
    const at = (this.at as number | null) ?? number.length;
    const from = Math.max(0, at - gone);
    if (number.length < 50) this.write(number.slice(0, from) + text + number.slice(at), this.at === null ? null : from + text.length);
  },
  placed(_sender: Component, event: Record<string, unknown>) {
    this.write(String(this.number), event['value'] as number | null);
    return true;
  },
  pressed(_sender: Component, event: Record<string, unknown>) {
    this.quiet = keyDown(String(event['value']), false);
    this.type(String(event['value']));
    return true;
  },
  held(_sender: Component, event: Record<string, unknown>) {
    if (event['value'] === '0') this.type('+', 1);
    return true;
  },
  released() {
    (this.quiet as (() => void) | undefined)?.();
    this.quiet = undefined;
    return true;
  },
  backTapped() {
    const number = String(this.number);
    const at = (this.at as number | null) ?? number.length;
    if (at) this.write(number.slice(0, at - 1) + number.slice(at), this.at === null ? null : at - 1);
    return true;
  },
  backHeld(_sender: Component, event: Record<string, unknown>) {
    (event as { preventDefault?: () => void }).preventDefault?.();
    this.write('', null);
    return true;
  },

  // ---- Calling
  callTapped() {
    const number = String(this.number);
    if (number) void this.call(number, () => telephony()?.dialEmergency(number));
    return true;
  },
  peopleTapped() {
    this.$.choose.setOpen(true);
    return true;
  },
  personChosen(_sender: Component, event: Record<string, unknown>) {
    const number = String(event['value']).replace(/[\s\-.()]/g, '');
    void this.call(number, () => telephony()?.dial(number, 0));
    return true;
  },
  /** The call has a window of its own, which Phone opens. */
  async call(number: string, dial: () => Promise<unknown> | undefined) {
    if (this.dialling) return;
    this.dialling = true;
    try {
      const call = await dial();
      if (!call) throw 'Failure';
      this.write('', null);
    } catch (error) {
      const name = typeof error === 'string' ? error : (error as { name?: string } | null)?.name;
      const trouble = troubleOf(error);
      this.$.trouble.set('title', name === 'BadNumberError' ? 'Emergency calls only' : (trouble?.title ?? 'Unable to call'));
      this.$.trouble.setContent(name === 'BadNumberError' ? `${number} is not an emergency number.` : (trouble?.message ?? 'It was not possible to make the call.'));
      this.$.trouble.setOpen(true);
    } finally {
      this.dialling = false;
    }
  },
  troubleSeen() {
    this.$.trouble.setOpen(false);
    return true;
  },
  closeTapped() {
    window.close();
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
