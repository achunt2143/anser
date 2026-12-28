import { activity, answer, files, storage, dataOf, type Stack } from '#kit';
import { nameOf, removeContact, type Contact } from '#kit/contacts.js';
import { view, type Component } from '@duyojs/duyo';

import { emergencyContacts, replaceEmergencyContact, setEmergencyContact } from '../ice.js';
import { importAll } from '../importing.js';
import { readVcards, writeVcards } from '#kit/vcard.js';
import './Choose.js';
import spec from './Settings.view.json';
import type { CodeBehind } from './Settings.view.gen.js';

const many = (count: number, one: string, more: string) => (count === 1 ? one : more.replace('{n}', String(count)));

/** How the list is ordered, who to call in an emergency, and moving many contacts at once. */
export default view(spec, {
  create() {
    this.inherited();
    this.$.order.setValue(this.byLast);
    this.peopleChanged();
  },
  peopleChanged() {
    if (!this.$.export) return;
    const some = (this.people as Contact[]).length > 0;
    for (const row of [this.$.export, this.$.delete, this.$.first, this.$.second]) row.setDisabled(!some);
    void this.showEmergency();
  },
  async showEmergency() {
    const ids = await emergencyContacts();
    if (this.destroyed) return;
    this.ids = ids;
    [this.$.first, this.$.second].forEach((row, index) => {
      const contact = (this.people as Contact[]).find(({ id }) => id === ids[index]);
      row.setDetail(contact ? nameOf(contact) : 'Select a contact');
    });
  },
  pages(): Stack {
    return this.$.pages as unknown as Stack;
  },
  tell(title: string, message: string) {
    this.$.say.setTitle(title);
    this.$.say.setContent(message);
    this.$.say.setOpen(true);
  },
  closeTapped() {
    this.doClosed({});
    return true;
  },
  orderChanged() {
    this.doOrder({ value: this.$.order.value });
    return true;
  },

  // ---- Emergency
  placeTapped(sender: Component) {
    this.place = dataOf<0 | 1>(sender);
    if (this.ids?.[this.place]) {
      this.$.iceMenu.setTitle(sender.get('content') as string);
      this.$.iceMenu.setOpen(true);
    } else this.chooseEmergency();
    return true;
  },
  iceChosen(_sender: Component, event: Record<string, unknown>) {
    if (event['value'] === 'change') this.chooseEmergency();
    else void setEmergencyContact(this.place, null).then(() => (this.showEmergency(), this.doChanged({})));
    return true;
  },
  chooseEmergency() {
    this.pages().push({ kind: 'Contacts.Choose', people: this.people, byLast: this.byLast, single: true, onChosen: 'emergencyPicked' }, this as unknown as Component);
  },
  emergencyPicked(sender: Component, event: Record<string, unknown>) {
    const [contact] = event['value'] as Contact[];
    if (!contact!.tel?.length) this.tell('ICE Contacts', "This contact doesn't have a phone number");
    else if (this.ids?.includes(contact!.id)) this.tell('ICE Contacts', 'This contact is already an existing ICE contact');
    else {
      this.pages().pop(sender);
      void setEmergencyContact(this.place, contact!.id).then(() => (this.showEmergency(), this.doChanged({})));
    }
    return true;
  },

  // ---- Import and export
  async importTapped() {
    const found = (await files('sdcard')).filter(({ name }) => /\.vcf$/i.test(name));
    if (!found.length) return this.tell('Import Contacts', 'There is no file with contacts (.vcf) on the memory card.');
    const fields = (await Promise.all(found.map(async (file) => readVcards(await file.text())))).flat();
    this.$.toast.say('Importing contacts…');
    const count = (await importAll(fields)).length;
    this.$.toast.say(many(count, 'Imported one contact', count ? 'Imported {n} contacts' : 'No contacts imported'));
    this.doChanged({});
  },
  exportTapped() {
    this.pages().push({ kind: 'Contacts.Choose', people: this.people, byLast: this.byLast, confirm: 'Export', onChosen: 'exportPicked' }, this as unknown as Component);
    return true;
  },
  exportPicked(sender: Component, event: Record<string, unknown>) {
    this.pages().pop(sender);
    this.some = event['value'] as Contact[];
    this.$.where.setOpen(true);
    return true;
  },
  async whereChosen(_sender: Component, event: Record<string, unknown>) {
    const some = this.some as Contact[];
    const file = await writeVcards(some);
    if (event['value'] === 'share') return void (await activity('share', { type: 'text/vcard', number: 1, blobs: [file], filenames: [file.name] }).catch(() => {}));
    const now = new Date();
    const stamp = [now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()].map((part) => String(part).padStart(2, '0')).join('');
    try {
      await answer(storage('sdcard').addNamed(file, `contacts/${file.name.replace(/\.vcf$/, '')}_${stamp}.vcf`));
      this.$.toast.say(`${some.length}/${some.length} contacts exported`);
    } catch (error) {
      console.error(error);
      this.tell('Export error', 'The contacts could not be written to the memory card.');
    }
  },

  // ---- Deleting many
  deleteTapped() {
    this.pages().push({ kind: 'Contacts.Choose', people: this.people, byLast: this.byLast, confirm: 'Delete', onChosen: 'deletePicked' }, this as unknown as Component);
    return true;
  },
  deletePicked(sender: Component, event: Record<string, unknown>) {
    this.chooser = sender;
    this.some = event['value'] as Contact[];
    this.$.ask.setContent(many(this.some.length, 'Delete 1 Contact? This cannot be undone.', 'Delete {n} Contacts? This cannot be undone.'));
    this.$.ask.setOpen(true);
    return true;
  },
  async deleteConfirmed() {
    this.$.ask.setOpen(false);
    this.pages().pop(this.chooser);
    const some = this.some as Contact[];
    for (const { id } of some) {
      await removeContact(id);
      await replaceEmergencyContact(id);
    }
    this.$.toast.say(many(some.length, '1 Contact removed', '{n} Contacts removed'));
    this.doChanged({});
  },
} satisfies CodeBehind & Record<string, unknown>);
