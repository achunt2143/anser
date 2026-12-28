import { allContacts, digitsOf, labelOf, nameOf, type Contact } from '#kit/contacts.js';
import { followKeySettings, keyDown } from '#kit/calls/tones.js';
import { people } from '#kit/people.js';
import { view, type Component } from '@duyojs/duyo';

import spec from './Keypad.view.json';
import type { CodeBehind } from './Keypad.view.gen.js';

/** The longest number the network takes. */
const MOST = 50;

interface Found {
  number: string;
  label: string;
  contact: Contact;
}

/** Whose number has these digits in it. Three are enough; after a `+` the country comes first, so it takes two more. */
export function numbersWith(typed: string, everybody: Contact[]): Found[] {
  const digits = digitsOf(typed);
  if (digits.length < (typed.startsWith('+') ? 5 : 3) || /[*#,]/.test(typed)) return [];
  return everybody.flatMap((contact) => (contact.tel ?? []).filter(({ value }) => digitsOf(value).includes(digits)).map(({ value, type }) => ({ number: value, label: labelOf(type?.[0] || 'other'), contact }))).slice(0, 50);
}

/** The keys to dial with, and whose number it may become. */
export default view(spec, {
  create() {
    this.inherited();
    this.at = null as number | null;
    this.everybody = [] as Contact[];
    this.found = [] as Found[];
    this.onDestroy(followKeySettings());
    this.onDestroy(() => (this.quiet as (() => void) | undefined)?.());
    this.numberChanged();
  },
  /** Who may be suggested: asked for again whenever the keys come into view. */
  async refresh() {
    this.everybody = await allContacts().catch(() => []);
    if (!this.destroyed) this.numberChanged();
  },
  numberChanged() {
    const number = this.number;
    if (!this.$.shown) return;
    if (this.at !== null && this.at >= number.length) this.at = null;
    this.$.shown.set('number', number);
    this.$.shown.set('at', this.at);
    this.$.back.setAttributes({ 'data-off': number ? undefined : '' });
    this.$.add.setAttributes({ 'aria-label': 'Add to contacts', 'data-off': number ? undefined : '' });
    const found = (this.found = numbersWith(number, this.everybody as Contact[]));
    const [first] = found;
    this.$.found.setAttributes({ 'data-off': first ? undefined : '' });
    if (!first) return;
    this.$.found.setContent(nameOf(first.contact));
    this.$.found.setDetail(`${first.label}, ${first.number}`);
    this.$.found.setValue(found.length > 1 ? String(found.length) : '');
  },
  /** Puts `text` where the mark is, instead of the `gone` characters before it. */
  type(text: string, gone = 0) {
    const at = (this.at as number | null) ?? this.number.length;
    if (this.number.length - gone + text.length > MOST) return;
    const from = Math.max(0, at - gone);
    const next = this.number.slice(0, from) + text + this.number.slice(at);
    this.at = this.at === null ? null : from + text.length;
    this.setNumber(next);
  },
  placed(_sender: Component, event: Record<string, unknown>) {
    this.at = event['value'] as number | null;
    this.$.shown.set('at', this.at);
    return true;
  },

  // ---- Keys
  pressed(_sender: Component, event: Record<string, unknown>) {
    const key = String(event['value']);
    this.quiet = keyDown(key, false);
    this.wasEmpty = !this.number;
    this.type(key);
    // The phone's own number needs no call button.
    if (this.number === '*#06#') this.doCall({ value: this.number });
    return true;
  },
  held(_sender: Component, event: Record<string, unknown>) {
    const key = event['value'];
    if (key === '0') this.type('+', 1);
    // A pause, after which the rest is sent as tones. It cannot be the first.
    else if (key === '*' && !this.wasEmpty) this.type(',', 1);
    else if (key === '1' && this.wasEmpty) {
      this.setNumber('');
      this.doVoicemail({});
    }
    return true;
  },
  released() {
    (this.quiet as (() => void) | undefined)?.();
    this.quiet = undefined;
    return true;
  },
  backTapped() {
    if (this.at !== 0) this.type('', 1);
    return true;
  },
  backHeld(_sender: Component, event: Record<string, unknown>) {
    (event as { preventDefault?: () => void }).preventDefault?.();
    this.at = null;
    this.setNumber('');
    return true;
  },

  // ---- What to do with the number
  callTapped() {
    if (this.number) this.doCall({ value: this.number });
    else this.doEmpty({});
    return true;
  },
  addTapped() {
    this.$.person.setTitle(this.number);
    this.$.person.setOpen(true);
    return true;
  },
  personChosen(_sender: Component, event: Record<string, unknown>) {
    if (event['value'] === 'new') people.create({ tel: this.number });
    else void people.addTo({ tel: this.number });
    return true;
  },
  foundTapped() {
    const found = this.found as Found[];
    if (found.length === 1) this.doCall({ value: found[0]!.number });
    else {
      this.$.matches.setTitle(`${found.length} matches for “${this.number}”`);
      this.$.matches.setOptions(found.map(({ contact, label, number }, index) => ({ value: index, label: `${nameOf(contact)}, ${label}, ${number}` })));
      this.$.matches.setOpen(true);
    }
    return true;
  },
  matchChosen(_sender: Component, event: Record<string, unknown>) {
    this.doCall({ value: (this.found as Found[])[Number(event['value'])]!.number });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
