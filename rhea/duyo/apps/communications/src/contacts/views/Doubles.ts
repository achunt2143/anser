import { dataOf } from '#kit';
import { initialsOf, nameOf, removeContact, saveContact, smallPhoto, type Contact } from '#kit/contacts.js';
import { view, type Component } from '@duyojs/duyo';

import { doublesOf, merged, type Double } from '#kit/duplicates.js';
import { replaceEmergencyContact } from '../ice.js';
import spec from './Doubles.view.json';
import type { CodeBehind } from './Doubles.view.gen.js';

/** Others who may be the same person, to put together into one contact. */
export default view(spec, {
  create() {
    this.inherited();
    const contact = this.contact as Contact;
    this.doubles = doublesOf(contact, this.people as Contact[]);
    const some = this.doubles.length > 0;
    this.$.page.setShowing(some);
    this.$.none.setShowing(!some);
    this.$.merge.setShowing(some);
    this.$.text.setContent(`These may be the same person as ${nameOf(contact)}. Those with a tick are put together into one contact.`);
    this.$.list.createComponents(
      (this.doubles as Double[]).map(({ contact: other, shares }) => ({
        kind: 'Kit.Item',
        data: other,
        content: nameOf(other),
        detail: shares.join(', '),
        picture: smallPhoto(other),
        initials: initialsOf(other) || '#',
        ontap: 'doubleTapped',
        attributes: { role: 'checkbox', 'aria-checked': 'true' },
        components: [{ kind: 'rhea.Icon', icon: 'tick' }],
      })),
      { owner: this },
    );
  },
  chosen(): Contact[] {
    return this.$.list.children.filter((row: Component) => row.children[0]!['showing'] !== false).map((row: Component) => dataOf<Contact>(row));
  },
  doubleTapped(sender: Component) {
    const tick = sender.children[0]!;
    const on = tick['showing'] === false;
    tick.setShowing(on);
    sender.set('attributes', { role: 'checkbox', 'aria-checked': String(on) });
    this.$.merge.setDisabled(!this.chosen().length);
    return true;
  },
  async mergeTapped() {
    this.$.merge.setDisabled(true);
    const others = this.chosen();
    // First the new one, then the old ones go: nothing is lost if this is cut short.
    const saved = await saveContact(merged(this.contact as Contact, others));
    for (const { id } of others) {
      await removeContact(id);
      await replaceEmergencyContact(id, saved.id);
    }
    this.doMerged({ value: saved, count: others.length });
  },
  closeTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
