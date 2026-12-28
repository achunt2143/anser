import { activity, dataOf } from '#kit';
import { firstOf, labelOf, largePhoto, removeContact, saveContact, type Address, type Contact, type ContactFields, type Labelled } from '#kit/contacts.js';
import { kind, view, type Component, type ComponentDefinition } from '@duyojs/duyo';

import { replaceEmergencyContact } from '../ice.js';
import { withSmallOne } from '#kit/photo.js';
import spec from './Form.view.json';
import type { CodeBehind } from './Form.view.gen.js';

type Group = 'tel' | 'email' | 'adr' | 'date' | 'note';

const KINDS: Record<'tel' | 'email' | 'adr' | 'date', string[]> = {
  tel: ['mobile', 'home', 'work', 'personal', 'faxHome', 'faxOffice', 'faxOther', 'other'],
  email: ['personal', 'home', 'work', 'other'],
  adr: ['current', 'home', 'work'],
  date: ['birthday', 'anniversary'],
};
const OWN = '\0own';
const NAMES: Record<Group, string> = { tel: 'Phone', email: 'Email', adr: 'Address', date: 'Date', note: 'Comment' };

/** One number, address, day or comment of the form, with its label and a button that takes it out. */
kind({
  name: 'Contacts.Entry',
  kind: 'duyo.Control',
  classes: 'form-group',
  published: { group: 'tel', type: '', fields: {} },
  events: { onChanged: '', onRemoved: '', onOwnLabel: '' },
  create() {
    this.inherited();
    const group = this['group'] as Group;
    const type = this['type'] as string;
    const value = this['fields'] as Record<string, string>;
    const field = (name: string, label: string, more: object = {}): ComponentDefinition => ({ name, kind: 'rhea.Field', label, value: value[name] ?? '', oninput: 'fieldChanged', ...more });
    const inputs: Record<Group, ComponentDefinition[]> = {
      tel: [field('value', 'Phone', { type: 'tel' }), field('carrier', 'Carrier')],
      email: [field('value', 'Email', { type: 'email' })],
      adr: [field('streetAddress', 'Street'), field('postalCode', 'Zip code'), field('locality', 'City'), field('countryName', 'Country')],
      date: [{ name: 'value', kind: 'rhea.DateField', label: 'Date', placeholder: 'Choose a day', value: value['value'] ?? '', to: new Date().getFullYear(), onChange: 'fieldChanged' }],
      note: [field('value', 'Comment', { multiline: true })],
    };
    this.createComponents(
      [
        { components: [...(group === 'note' ? [] : [{ name: 'kind', kind: 'rhea.Select', label: 'Label', value: type, onChange: 'kindChanged' }]), ...inputs[group]] },
        { kind: 'rhea.RoundButton', size: 'small', tone: 'bare', classes: 'form-remove', icon: 'close', label: `Remove ${NAMES[group].toLowerCase()}`, ontap: 'removeTapped' },
      ],
      { owner: this },
    );
    this['showKinds']();
  },
  showKinds() {
    const group = this['group'] as Group;
    if (group === 'note') return;
    const known = KINDS[group];
    const type = this['type'] as string;
    const own = type && !known.includes(type) ? [type] : [];
    this.$.kind!.setOptions([...[...known, ...own].map((value) => ({ value, label: labelOf(value) })), ...(group === 'date' ? [] : [{ value: OWN, label: 'Own label…' }])]);
    this.$.kind!.setValue(type);
  },
  typeChanged() {
    if (this.$.kind) this['showKinds']();
  },
  kindChanged(_sender: Component, event: Record<string, unknown>) {
    const type = String(event['value']);
    if (type === OWN) {
      this.$.kind!.setValue(this['type']);
      (this as unknown as { doOwnLabel(event: object): void }).doOwnLabel({ entry: this });
    } else {
      this.set('type', type);
      (this as unknown as { doChanged(event: object): void }).doChanged({});
    }
    return true;
  },
  fieldChanged() {
    (this as unknown as { doChanged(event: object): void }).doChanged({});
    return true;
  },
  removeTapped() {
    (this as unknown as { doRemoved(event: object): void }).doRemoved({ entry: this });
    return true;
  },
  /** What is in it, or `null` when it is empty. */
  read(): Record<string, string> | null {
    const names = Object.keys(this.$).filter((name) => name !== 'kind');
    const values = Object.fromEntries(names.map((name) => [name, String(this.$[name]!['value'] ?? '').trim()]));
    return names.some((name) => name !== 'carrier' && values[name]) ? values : null;
  },
});

interface Entry extends Component {
  type: string;
  read(): Record<string, string> | null;
}

const isoDay = (date: Date): string => new Date(date).toISOString().slice(0, 10);

/** Makes a contact, or changes one. */
export default view(spec, {
  create() {
    this.inherited();
    this.contactChanged();
  },
  contactChanged() {
    if (!this.$.remove) return;
    const contact = (this.contact ?? {}) as ContactFields & { id?: string };
    const known = !!contact.id;
    this.$.header.setContent(known ? 'Edit contact' : 'Add contact');
    this.$.remove.setShowing(known);
    this.photo = largePhoto(contact);
    this.photoIsNew = false;
    this.showPhoto();
    this.$.given.setValue(firstOf(contact.givenName) || (firstOf(contact.familyName) ? '' : firstOf(contact.name)));
    this.$.family.setValue(firstOf(contact.familyName));
    this.$.org.setValue(firstOf(contact.org));
    for (const group of ['tel', 'email', 'adr', 'date', 'note'] as const) this.$[group].destroyComponents();
    const labelled = (group: 'tel' | 'email', list: Labelled[] | null | undefined) => list?.forEach(({ type, value, carrier }) => this.add(group, type?.[0] ?? 'other', { value, carrier: carrier ?? '' }));
    labelled('tel', contact.tel);
    labelled('email', contact.email);
    contact.adr?.forEach(({ type, ...address }: Address) => this.add('adr', type?.[0] ?? 'current', address));
    if (contact.bday) this.add('date', 'birthday', { value: isoDay(contact.bday) });
    if (contact.anniversary) this.add('date', 'anniversary', { value: isoDay(contact.anniversary) });
    contact.note?.filter(Boolean).forEach((value) => this.add('note', '', { value }));
    if (!known) for (const group of ['tel', 'email'] as const) if (!this.$[group].children.length) this.add(group, KINDS[group][0]!, {});
    this.changed();
  },
  add(group: Group, type: string, fields: object) {
    this.$[group].createComponent({ kind: 'Contacts.Entry', group, type, fields, onChanged: 'changed', onRemoved: 'entryRemoved', onOwnLabel: 'ownLabel' }, { owner: this });
    if (group === 'date') this.$.addDate.setShowing(this.$.date.children.length < 2);
  },
  entries(group: Group): Entry[] {
    return this.$[group].children as unknown as Entry[];
  },
  addTapped(sender: Component) {
    const group = dataOf<Group>(sender);
    const used = this.entries(group).map(({ type }: Entry) => type);
    const kinds = group === 'note' ? [''] : KINDS[group];
    this.add(group, kinds.find((one) => !used.includes(one)) ?? kinds[0]!, {});
    this.changed();
    return true;
  },
  entryRemoved(_sender: Component, event: Record<string, unknown>) {
    (event['entry'] as Component).destroy();
    this.$.addDate.setShowing(this.$.date.children.length < 2);
    this.changed();
    return true;
  },
  ownLabel(_sender: Component, event: Record<string, unknown>) {
    this.labelling = event['entry'];
    this.$.label.setValue('');
    this.$.custom.setOpen(true);
    return true;
  },
  labelled() {
    const label = this.$.label.value.trim();
    if (label) (this.labelling as Component).set('type', label);
    this.$.custom.setOpen(false);
    return true;
  },
  labelCancelled() {
    this.$.custom.setOpen(false);
    return true;
  },
  /** An empty contact cannot be saved. */
  changed() {
    const some = [this.$.given, this.$.family, this.$.org].some((field) => field.value.trim()) || (['tel', 'email', 'adr', 'date', 'note'] as const).some((group) => this.entries(group).some((entry: Entry) => entry.read()));
    this.$.done.setDisabled(!some);
    return true;
  },
  showPhoto() {
    this.$.photo.setSrc(this.photo);
    this.$.photoText.setContent(this.photo ? 'Edit Picture' : 'Add Picture');
  },
  photoTapped() {
    if (this.photo) this.$.photoMenu.setOpen(true);
    else void this.pickPhoto();
    return true;
  },
  photoChosen(_sender: Component, event: Record<string, unknown>) {
    if (event['value'] === 'change') void this.pickPhoto();
    else {
      this.photo = null;
      this.photoIsNew = true;
      this.showPhoto();
    }
    return true;
  },
  async pickPhoto() {
    const size = Math.round(Math.min(window.innerWidth, 640) * devicePixelRatio);
    const picked = await activity<{ blob: Blob }>('pick', { type: 'image/jpeg', width: size, height: size }).catch(() => null);
    if (!picked?.blob || this.destroyed) return;
    this.photo = picked.blob;
    this.photoIsNew = true;
    this.showPhoto();
  },
  async doneTapped() {
    if (this.saving) return;
    this.saving = true;
    this.$.done.setDisabled(true);
    const old = (this.contact ?? {}) as ContactFields & { id?: string };
    const read = (group: Group) => this.entries(group).flatMap((entry: Entry) => entry.read()?.['value'] === undefined && group !== 'adr' ? [] : entry.read() ? [{ entry, fields: entry.read()! }] : []) as Array<{ entry: Entry; fields: Record<string, string> }>;
    const list = <T>(some: T[]): T[] | null => (some.length ? some : null);
    const day = (type: string) => read('date').find(({ entry }) => entry.type === type)?.fields['value'];
    const [given, family, org] = [this.$.given.value.trim(), this.$.family.value.trim(), this.$.org.value.trim()];
    const name = [given, family].filter(Boolean).join(' ') || org;
    try {
      const saved = await saveContact({
        ...old,
        givenName: given ? [given] : null,
        familyName: family ? [family] : null,
        name: name ? [name] : null,
        org: org ? [org] : null,
        tel: list(read('tel').map(({ entry, fields }) => ({ type: [entry.type], value: fields['value']!, ...(fields['carrier'] ? { carrier: fields['carrier'] } : {}) }))),
        email: list(read('email').map(({ entry, fields }) => ({ type: [entry.type], value: fields['value']! }))),
        adr: list(read('adr').map(({ entry, fields }) => ({ type: [entry.type], ...fields }))),
        note: list(read('note').map(({ fields }) => fields['value']!)),
        bday: day('birthday') ? new Date(`${day('birthday')}T00:00:00Z`) : null,
        anniversary: day('anniversary') ? new Date(`${day('anniversary')}T00:00:00Z`) : null,
        photo: this.photoIsNew ? (this.photo ? await withSmallOne(this.photo as Blob) : null) : (old.photo ?? null),
      });
      this.doSaved({ value: saved, isNew: !old.id });
    } catch (error) {
      console.error(error);
      this.saving = false;
      this.$.done.setDisabled(false);
      this.$.trouble.setContent(String((error as Error)?.message || error));
      this.$.trouble.setOpen(true);
    }
  },
  closeTapped() {
    this.doClosed({});
    return true;
  },
  deleteTapped() {
    this.$.ask.setOpen(true);
    return true;
  },
  async deleteConfirmed() {
    const { id } = this.contact as Contact;
    await removeContact(id);
    await replaceEmergencyContact(id);
    this.doDeleted({ value: id });
  },
} satisfies CodeBehind & Record<string, unknown>);
