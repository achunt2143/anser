import type { Contact, Labelled } from '#kit/contacts.js';
import { nameOf } from '#kit/contacts.js';

import { writeVcards } from '#kit/vcard.js';

/** What another app asked for when it opened Contacts to choose somebody. */
export interface Wanted {
  type: string | string[];
  fullContact?: boolean;
  contactProperties?: Array<'tel' | 'email'>;
}

export interface Value extends Labelled {
  field: 'tel' | 'email';
}

const typeOf = ({ type }: Wanted): string => (Array.isArray(type) ? type[0]! : type);
const FIELDS: Record<string, Array<'tel' | 'email'>> = { 'webcontacts/tel': ['tel'], 'webcontacts/email': ['email'] };

/** The numbers and addresses to choose from; `null` when the person as such is wanted. */
export function valuesFor(wanted: Wanted, contact: Contact): Value[] | null {
  const type = typeOf(wanted);
  if (/vcard|directory/.test(type) || (type === 'webcontacts/contact' && wanted.fullContact)) return null;
  const fields = type === 'webcontacts/select' ? (wanted.contactProperties ?? ['tel']) : (FIELDS[type] ?? ['tel']);
  return fields.flatMap((field) => (contact[field] ?? []).map((one) => ({ ...one, field })));
}

/** Why somebody cannot be chosen. */
export function missing(wanted: Wanted): string {
  const type = typeOf(wanted);
  const both = type === 'webcontacts/select' && wanted.contactProperties?.length === 2;
  return `This contact does not have ${both ? 'a phone number or email address' : type === 'webcontacts/email' || wanted.contactProperties?.[0] === 'email' ? 'an email address' : 'a phone number'}`;
}

/** The answer, in the shape each kind of request expects. */
export async function resultFor(wanted: Wanted, contact: Contact, value: Value | null): Promise<unknown> {
  const type = typeOf(wanted);
  if (/vcard|directory/.test(type)) {
    const file = await writeVcards([contact]);
    return { name: file.name, blob: file };
  }
  if (!value) return contact;
  const { field, ...entry } = value;
  const name = nameOf(contact);
  if (type === 'webcontacts/tel') return { ...contact, tel: [entry] };
  if (type === 'webcontacts/select') return { name, contact, select: [entry] };
  return field === 'email' ? { name, email: entry.value } : { name, number: entry.value };
}
