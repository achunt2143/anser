import { activity, onShown } from '#kit';
import { allContacts, digitsOf, initialsOf, labelOf, nameOf, plain, sameNumber, smallPhoto, type Contact, type Labelled } from '#kit/contacts.js';
import { kind, view, type Component } from '@duyojs/duyo';

import { keepDraft } from '../drafts.js';
import { isNumber, refreshNames, whose } from '#kit/names.js';
import { onMessages, send, whyNot, type Message } from '../store.js';
import { counterFor } from './Conversation.js';
import spec from './New.view.json';
import type { CodeBehind } from './New.view.gen.js';

interface Found {
  id: string;
  contact: Contact;
  number: Labelled;
}

/** Somebody whose name or number fits what is being typed. */
kind({
  name: 'Messages.Person',
  kind: 'rhea.Row',
  events: { onChosen: '' },
  components: [{ name: 'person', kind: 'rhea.Item', ontap: 'personTapped' }],
  itemChanged() {
    const { contact, number } = this['item'] as Found;
    const { person } = this.$ as Record<string, Component>;
    if (!person) return;
    person.setContent(nameOf(contact));
    person.set('detail', `${labelOf(number.type?.[0] || 'other')}, ${number.value}`);
    person.set('picture', smallPhoto(contact));
    person.set('initials', initialsOf(contact) || '#');
  },
  personTapped() {
    (this as unknown as { doChosen(event: object): void }).doChosen({ value: (this['item'] as Found).number.value });
    return true;
  },
});

const MOST = 20;

/** A message to somebody new, or to several people. */
export default view(spec, {
  create() {
    this.inherited();
    this.numbers = [...(this.people as string[])];
    this.known = [] as Contact[];
    this.sent = false;
    this.draft = Number(this.draftId) || Date.now();
    this.$.composer.setValue(this.text);
    this.onDestroy(onShown((shown) => !shown && void this.keep()));
    void allContacts().then((all) => (this.known = all), () => {});
    void refreshNames().then(() => !this.destroyed && this.showPeople());
    this.showPeople();
  },
  showPeople() {
    this.$.to.setPeople((this.numbers as string[]).map((number) => ({ id: number, name: whose(number) ? nameOf(whose(number)!.contact) : number })));
    this.typed();
  },
  add(number: string) {
    if (!(this.numbers as string[]).some((known) => sameNumber(known, number) || known === number)) this.numbers = [...this.numbers, number];
    this.$.to.setWords('');
    this.$.found.setItems([]);
    this.showPeople();
  },
  /** A whole number counts when the field is left; a name has to be chosen. */
  added() {
    const words = this.$.to.words.trim();
    if (isNumber(words)) this.add(words);
    else if (this.$.found.items.length === 1) this.add((this.$.found.items[0] as Found).number.value);
    return true;
  },
  removed(_sender: Component, event: Record<string, unknown>) {
    this.numbers = (this.numbers as string[]).filter((number) => number !== event['value']);
    this.showPeople();
    return true;
  },
  wordsTyped() {
    const words = plain(this.$.to.words);
    const digits = digitsOf(words);
    const found: Found[] = [];
    if (words) {
      for (const contact of this.known as Contact[]) {
        const names = plain(`${nameOf(contact)} ${contact.givenName?.[0] ?? ''} ${contact.familyName?.[0] ?? ''}`).split(/\s+/);
        const named = words.split(/\s+/).every((word) => names.some((name) => name.startsWith(word)));
        (contact.tel ?? []).forEach((number, at) => {
          if (named || (digits.length > 1 && digitsOf(number.value).includes(digits))) found.push({ id: `${contact.id}/${at}`, contact, number });
        });
        if (found.length >= MOST) break;
      }
    }
    this.$.found.setItems(found);
    this.typed();
    return true;
  },
  personChosen(_sender: Component, event: Record<string, unknown>) {
    this.add(String(event['value']));
    return true;
  },
  async contactsTapped() {
    const picked = await activity<{ select?: Labelled[]; number?: string }>('pick', { type: 'webcontacts/select', contactProperties: ['tel'] }).catch(() => null);
    const number = picked?.select?.[0]?.value;
    if (number && !this.destroyed) this.add(number);
  },
  typed() {
    const text = this.$.composer.value;
    this.$.composer.setReady(!!text.trim() && ((this.numbers as string[]).length > 0 || isNumber(this.$.to.words)));
    void counterFor(text).then((counter) => !this.destroyed && this.$.composer.value === text && this.$.composer.setCounter(counter));
    return true;
  },
  keep(): Promise<void> {
    return this.sent ? Promise.resolve() : keepDraft({ id: Number(this.draft), threadId: null, recipients: this.numbers, text: this.$.composer.value });
  },
  closeTapped() {
    if (this.$.composer.value.trim() || (this.numbers as string[]).length) this.doSaid({ value: 'Message saved as draft' });
    void this.keep().then(() => this.doClosed({}));
    return true;
  },
  sendTapped() {
    this.added();
    const numbers = this.numbers as string[];
    const text = this.$.composer.value;
    this.$.composer.setReady(false);
    // The network may need a minute. As soon as the phone has the message, its conversation can be shown.
    const stop = onMessages((what, message?: Message) => {
      if (what !== 'sending' || !message || message.body !== text || this.sent) return;
      stop();
      this.leave(numbers.length === 1 ? { threadId: message.threadId, number: message.receiver } : { count: numbers.length });
    });
    this.onDestroy(stop);
    void Promise.allSettled(numbers.map((number) => send(number, text))).then((results) => {
      const failed = results.find((result) => result.status === 'rejected');
      if (!failed || this.destroyed || this.sent) return;
      const { title, content } = whyNot(failed.reason);
      this.$.say.setTitle(title);
      this.$.say.setContent(content);
      this.$.say.setOpen(true);
      this.typed();
    });
    return true;
  },
  leave(to: object) {
    this.sent = true;
    void keepDraft({ id: Number(this.draft), threadId: null, recipients: [], text: '' });
    this.doSent(to);
  },
} satisfies CodeBehind & Record<string, unknown>);
