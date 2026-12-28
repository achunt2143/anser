import { onActivity, onShown, openedFor, type Activity, type Stack } from '#kit';
import { kept } from '#kit/db.js';
import { allContacts, getContact, labelOf, onContactsChange, type Contact, type ContactFields } from '#kit/contacts.js';
import { view, type Component, type ComponentDefinition } from '@duyojs/duyo';

import { emergencyContacts } from '../ice.js';
import { importAll } from '#kit/importing.js';
import { missing, resultFor, valuesFor, type Value, type Wanted } from '../picking.js';
import { readVcards } from '#kit/vcard.js';
import './Details.js';
import './Doubles.js';
import './Form.js';
import './List.js';
import type { List } from './List.js';
import './Settings.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';

interface Request extends Partial<Wanted> {
  params?: Record<string, string>;
  blob?: Blob;
}

/** Fields another app hands over for a new contact, or to add to one: `{ tel, email, givenName… }`. */
export const fieldsFrom = (params: Record<string, string> = {}): ContactFields => {
  const list = (name: string) => (params[name] ? [params[name]] : null);
  const labelled = (name: string, type: string) => (params[name] ? [{ type: [type], value: params[name] }] : null);
  return {
    givenName: list('givenName'),
    familyName: list('familyName') ?? list('lastName'),
    org: list('org') ?? list('company'),
    tel: labelled('tel', 'mobile'),
    email: labelled('email', 'personal'),
    note: list('note'),
    adr: params['address'] ? [{ type: ['current'], streetAddress: params['address'] }] : null,
  };
};

/** Everybody the phone knows. Other apps open it to choose, to add or to show somebody. */
export default view(spec, {
  create() {
    this.inherited();
    this.people = [] as Contact[];
    this.ids = [] as Array<string | null>;
    this.byLast = false;
    // The first picture of an activity is the page it is for, not the list under it.
    if (!this.inside && openedFor('activity')) this.$.header.setSearch(false);
    this.onDestroy(onContactsChange(() => this.refreshSoon()));
    this.onDestroy(onShown(() => this.refreshSoon()));
    // As a page of Phone it does not take what others ask of Phone.
    if (!this.inside) onActivity<Request>((activity) => void this.activityCame(activity));
    void this.refresh();
  },

  // ---- The list
  /** Many changes at once, as an import makes them, are one new list. */
  refreshSoon() {
    clearTimeout(this.soon);
    this.soon = setTimeout(() => !this.destroyed && void this.refresh(), 60);
  },
  async refresh() {
    const [people, ids, byLast] = await Promise.all([allContacts(), emergencyContacts(), kept.get('order.lastname', false)]);
    if (this.destroyed) return;
    Object.assign(this, { people, ids, byLast });
    this.show();
    for (const panel of this.pages().pages) {
      const page = panel.children[0]!;
      if (page.kind === 'Contacts.Settings') page.set('people', people);
      if (page.kind === 'Contacts.Details') {
        const now = people.find(({ id }) => id === (page['contact'] as Contact).id);
        if (now) page.set('contact', now);
      }
    }
  },
  show() {
    const words = this.searching ? this.$.words.value : '';
    const some = (this.$.list as unknown as List).show({ people: this.people as Contact[], byLast: this.byLast, words, emergency: this.mode === 'pick' ? [] : (this.ids as string[]) });
    this.$.list.setShowing(some);
    this.$.empty.setShowing(!some);
    if (some) return;
    const none = !(this.people as Contact[]).length;
    this.$.empty.setContent(none ? 'No contacts' : 'No contacts found');
    this.$.empty.setDetail(none ? 'Add somebody, or bring your contacts from a memory card.' : 'Nobody has this name or number.');
    this.$.firstOne.setShowing(none && this.mode !== 'pick');
    this.$.bring.setShowing(none && this.mode !== 'pick');
  },
  pages(): Stack {
    return this.$.pages as unknown as Stack;
  },
  push(definition: ComponentDefinition): Component {
    return this.pages().push(definition, this as unknown as Component, this.mode !== 'task' || this.pages().pages.length > 0);
  },
  tell(message: string) {
    this.$.say.setContent(message);
    this.$.say.setOpen(true);
  },

  // ---- The header
  searchTapped() {
    this.search(true);
    return true;
  },
  search(on: boolean) {
    this.searching = on;
    this.$.words.setValue('');
    this.$.words.setShowing(on);
    this.$.header.setSearch(!on);
    this.$.header.setAction(on ? 'back' : this.mode === 'pick' ? 'close' : '');
    this.$.header.setContent(on ? 'Search' : this.mode === 'pick' ? 'Select a contact' : 'Contacts');
    this.$.add.setShowing(!on && this.mode !== 'pick');
    this.$.settings.setShowing(!on && this.mode !== 'pick');
    this.show();
    if (on) requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-duyo-id="${this.$.words.id}"] input`)?.focus());
  },
  wordsChanged() {
    this.show();
    return true;
  },
  actionTapped() {
    if (this.searching) this.search(false);
    else this.finish(null);
    return true;
  },
  addTapped() {
    this.push({ kind: 'Contacts.Form', onSaved: 'saved' });
    return true;
  },
  settingsTapped() {
    this.push({ kind: 'Contacts.Settings', people: this.people, byLast: this.byLast, onOrder: 'ordered', onChanged: 'peopleChanged' });
    return true;
  },
  ordered(_sender: Component, event: Record<string, unknown>) {
    this.byLast = !!event['value'];
    void kept.set('order.lastname', this.byLast);
    this.show();
    return true;
  },
  peopleChanged() {
    this.refreshSoon();
    return true;
  },

  // ---- Somebody
  picked(_sender: Component, event: Record<string, unknown>) {
    const contact = event['value'] as Contact;
    if (this.mode === 'pick') void this.choose(contact);
    else this.push({ kind: 'Contacts.Details', contact, onEdit: 'edited', onDoubles: 'doublesWanted' });
    return true;
  },
  edited(_sender: Component, event: Record<string, unknown>) {
    this.push({ kind: 'Contacts.Form', contact: event['value'], onSaved: 'saved', onDeleted: 'deleted' });
    return true;
  },
  doublesWanted(_sender: Component, event: Record<string, unknown>) {
    this.push({ kind: 'Contacts.Doubles', contact: event['value'], people: this.people, onMerged: 'merged' });
    return true;
  },
  saved(sender: Component, event: Record<string, unknown>) {
    const contact = event['value'] as Contact;
    if (this.mode === 'task') return (this.finish({ contact }), true);
    this.pages().pop(sender);
    if (event['isNew']) this.$.toast.say('Contact added');
    this.refreshSoon();
    return true;
  },
  deleted() {
    if (this.mode === 'task') return (this.finish(null), true);
    this.pages().clear();
    this.$.toast.say('1 Contact removed');
    this.refreshSoon();
    return true;
  },
  merged(sender: Component, event: Record<string, unknown>) {
    this.pages().pop(sender);
    this.$.toast.say(event['count'] === 1 ? 'Merged with 1 contact' : `Merged with ${String(event['count'])} contacts`);
    this.refreshSoon();
    return true;
  },

  // ---- For other apps
  async activityCame(activity: Activity<Request>) {
    const { name, data } = activity.source;
    this.activity = activity;
    this.pages().clear();
    if (name === 'pick') {
      this.setMode('pick');
      this.search(false);
      return;
    }
    this.setMode('task');
    const closing = { onClosed: 'taskClosed' };
    if (data.blob) {
      const some = await importAll(readVcards(await data.blob.text()));
      await this.refresh();
      const only = some.length === 1 ? await getContact(some[0]!.id) : null;
      if (only) this.push({ kind: 'Contacts.Details', contact: only, action: 'close', onEdit: 'edited', onDoubles: 'doublesWanted', ...closing });
      else this.$.header.setAction('close');
      this.$.toast.say(only ? 'Imported one contact' : some.length ? `Imported ${some.length} contacts` : 'No contacts imported');
      return;
    }
    const known = data.params?.['id'] ? await getContact(data.params['id']) : null;
    if (name === 'open' && known) this.push({ kind: 'Contacts.Details', contact: known, action: 'close', onEdit: 'edited', onDoubles: 'doublesWanted', ...closing });
    else if (name === 'open') activity.postError('No such contact');
    else {
      const added = fieldsFrom(data.params);
      const contact = known ? { ...known, tel: [...(known.tel ?? []), ...(added.tel ?? [])], email: [...(known.email ?? []), ...(added.email ?? [])] } : added;
      this.push({ kind: 'Contacts.Form', contact, onSaved: 'saved', onDeleted: 'deleted', ...closing });
    }
  },
  /** Gives the other app its answer; `null` for none. */
  finish(result: unknown) {
    const activity = this.activity as Activity<Request> | undefined;
    if (!activity) return;
    if (result === null) activity.postError('ActivityCanceled');
    else activity.postResult(result);
  },
  taskClosed() {
    this.finish(null);
    return true;
  },
  async choose(contact: Contact) {
    const wanted = (this.activity as Activity<Wanted>).source.data;
    const values = valuesFor(wanted, contact);
    this.chosen = contact;
    this.choices = values;
    if (!values || values.length === 1) this.finish(await resultFor(wanted, contact, values?.[0] ?? null));
    else if (!values.length) this.tell(missing(wanted));
    else {
      this.$.values.setOptions(values.map(({ type, value, carrier }, index) => ({ value: String(index), label: [value, labelOf(type?.[0] || 'other'), carrier].filter(Boolean).join(', ') })));
      this.$.values.setOpen(true);
    }
  },
  async valueChosen(_sender: Component, event: Record<string, unknown>) {
    this.finish(await resultFor((this.activity as Activity<Wanted>).source.data, this.chosen as Contact, (this.choices as Value[])[Number(event['value'])]!));
  },
  sayClosed() {
    this.$.say.setOpen(false);
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
