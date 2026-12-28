import { activity, dataOf } from '#kit';
import { firstOf, labelOf, largePhoto, nameOf, saveContact, type Address, type Contact } from '#kit/contacts.js';
import { view, type Component, type ComponentDefinition } from '@duyojs/duyo';

import { call, type CallTrouble } from '#kit/calls/calling.js';
import { writeVcards } from '#kit/vcard.js';
import spec from './Details.view.json';
import type { CodeBehind } from './Details.view.gen.js';

export const addressText = (address: Address): string => [address.streetAddress, [address.postalCode, address.locality].filter(Boolean).join(' '), address.region, address.countryName].filter(Boolean).join('\n');

/** Days are kept at midnight in Greenwich, whatever the phone's time zone is. */
export const dateText = (date: Date): string => new Date(date).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

/** Somebody: numbers to call and write to, addresses, days and notes. */
export default view(spec, {
  create() {
    this.inherited();
    this.contactChanged();
  },
  contactChanged() {
    const contact = this.contact as Contact | null;
    if (!contact || !this.$.body) return;
    this.$.header.setAction(this.action);
    this.$.header.setContent(nameOf(contact));
    const favorite = !!contact.category?.includes('favorite');
    const labelled = (type: string[] | null | undefined, ...parts: ComponentDefinition[]): ComponentDefinition[] => [{ kind: 'rhea.Subheader', content: labelOf(type?.[0] || 'other') }, ...parts];
    const text = (content: string): ComponentDefinition => ({ classes: 'person-text', content });
    const photo = largePhoto(contact);
    const parts: ComponentDefinition[] = [
      ...(photo ? [{ kind: 'rhea.Picture', classes: 'cover', src: photo, label: nameOf(contact) }] : []),
      ...(firstOf(contact.org) && firstOf(contact.org) !== nameOf(contact) ? [{ classes: 'person-company', content: firstOf(contact.org) }] : []),
      ...(contact.tel ?? []).flatMap(({ type, value, carrier }) =>
        labelled(type, {
          kind: 'Kit.Item',
          content: value,
          detail: carrier ?? '',
          data: value,
          attributes: { 'aria-label': `Call ${value}` },
          ontap: 'callTapped',
          components: [
            { kind: 'Kit.RoundButton', size: 'small', tone: 'accent', icon: 'phone', label: `Call ${value}`, data: value, ontap: 'callTapped' },
            { kind: 'Kit.RoundButton', size: 'small', tone: 'accent', icon: 'message', label: `Write to ${value}`, data: value, ontap: 'messageTapped' },
          ],
        }),
      ),
      ...(contact.email ?? []).flatMap(({ type, value }) =>
        labelled(type, {
          kind: 'Kit.Item',
          content: value,
          data: value,
          ontap: 'mailTapped',
          components: [{ kind: 'Kit.RoundButton', size: 'small', tone: 'accent', icon: 'mail', label: `E-mail to ${value}`, data: value, ontap: 'mailTapped' }],
        }),
      ),
      ...(contact.adr ?? []).filter(addressText).flatMap((address) => labelled(address.type ?? ['current'], text(addressText(address)))),
      ...(contact.bday ? labelled(['birthday'], text(dateText(contact.bday))) : []),
      ...(contact.anniversary ? labelled(['anniversary'], text(dateText(contact.anniversary))) : []),
      ...(contact.note?.filter(Boolean).length ? [{ kind: 'rhea.Subheader', content: 'Comments' }, ...contact.note.filter(Boolean).map(text)] : []),
      // Somebody who is not saved can only be looked at.
      ...(contact.id
        ? [
            { kind: 'rhea.Subheader', content: 'This contact' },
            { kind: 'rhea.Item', content: favorite ? 'Remove as Favorite' : 'Add as Favorite', icon: favorite ? 'star-on' : 'star', ontap: 'favoriteTapped' },
            { kind: 'rhea.Item', content: 'Share Contact', icon: 'share', ontap: 'shareTapped' },
            { kind: 'rhea.Item', content: 'Find duplicate contacts', icon: 'people', ontap: 'doublesTapped' },
          ]
        : []),
    ];
    this.$.edit.setShowing(!!contact.id);
    this.$.body.destroyComponents();
    this.$.body.createComponents(parts, { owner: this });
  },
  closeTapped() {
    this.doClosed({});
    return true;
  },
  editTapped() {
    this.doEdit({ value: this.contact });
    return true;
  },
  doublesTapped() {
    this.doDoubles({ value: this.contact });
    return true;
  },
  callTapped(sender: Component) {
    const say = (trouble: CallTrouble) => {
      if (this.destroyed) return;
      this.$.trouble.setTitle(trouble.title);
      this.$.trouble.setContent(trouble.message);
      this.$.trouble.setOpen(true);
    };
    call(dataOf<string>(sender), say).catch(say);
    return true;
  },
  // The other app takes over; coming back without a message is no trouble.
  messageTapped(sender: Component) {
    void activity('new', { type: 'websms/sms', number: dataOf<string>(sender) }).catch(() => {});
    return true;
  },
  mailTapped(sender: Component) {
    void activity('new', { type: 'mail', URI: `mailto:${dataOf<string>(sender)}` }).catch(() => {});
    return true;
  },
  async favoriteTapped() {
    const contact = this.contact as Contact;
    const others = (contact.category ?? []).filter((one) => one !== 'favorite');
    this.setContact(await saveContact({ ...contact, category: others.length === (contact.category ?? []).length ? [...others, 'favorite'] : others }));
  },
  async shareTapped() {
    const file = await writeVcards([this.contact as Contact]);
    await activity('share', { type: 'text/vcard', number: 1, blobs: [file], filenames: [file.name] }).catch(() => {});
  },
} satisfies CodeBehind & Record<string, unknown>);
