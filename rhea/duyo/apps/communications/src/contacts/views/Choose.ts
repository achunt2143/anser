import type { Contact } from '#kit/contacts.js';
import { view } from '@duyojs/duyo';

import spec from './Choose.view.json';
import type { CodeBehind } from './Choose.view.gen.js';
import type { List } from './List.js';

/** Some people out of all, or a single one. */
export default view(spec, {
  create() {
    this.inherited();
    this.marked = new Set<string>();
    this.$.done.setContent(this.confirm);
    this.$.done.setShowing(!this.single);
    this.$.all.setShowing(!this.single);
    this.show();
  },
  show() {
    const marked = this.marked as Set<string>;
    const people = this.people as Contact[];
    this.$.header.setContent(marked.size ? `${marked.size} selected` : this.single ? 'Select a contact' : 'Contacts');
    this.$.done.setDisabled(!marked.size);
    this.$.none.setDisabled(!marked.size);
    this.$.every.setDisabled(marked.size === people.length);
    (this.$.list as unknown as List).show({ people, byLast: this.byLast, ...(this.single ? {} : { marked }) });
  },
  picked(_sender, event) {
    const contact = event['value'] as Contact;
    if (this.single) {
      this.doChosen({ value: [contact] });
      return true;
    }
    if (!this.marked.delete(contact.id)) this.marked.add(contact.id);
    this.show();
    return true;
  },
  noneTapped() {
    this.marked = new Set<string>();
    this.show();
    return true;
  },
  everyTapped() {
    this.marked = new Set((this.people as Contact[]).map(({ id }) => id));
    this.show();
    return true;
  },
  doneTapped() {
    this.doChosen({ value: (this.people as Contact[]).filter(({ id }) => this.marked.has(id)) });
    return true;
  },
  closeTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
