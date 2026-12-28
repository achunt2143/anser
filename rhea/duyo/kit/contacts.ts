import { answer, phone, type Request } from './phone.js';

/** The phone's contacts (`navigator.mozContacts`), for every app that shows people. */
export interface Labelled {
  type?: string[] | null;
  value: string;
  carrier?: string | null;
}

export interface Address {
  type?: string[] | null;
  streetAddress?: string | null;
  locality?: string | null;
  region?: string | null;
  postalCode?: string | null;
  countryName?: string | null;
}

export interface Contact {
  id: string;
  name: string[] | null;
  givenName: string[] | null;
  familyName: string[] | null;
  org: string[] | null;
  tel: Labelled[] | null;
  email: Labelled[] | null;
  adr: Address[] | null;
  note: string[] | null;
  url: Labelled[] | null;
  /** The picture, and after it a small one for lists. */
  photo: Blob[] | null;
  /** `favorite` among them. */
  category: string[] | null;
  bday: Date | null;
  anniversary: Date | null;
  updated: Date | null;
}

export type ContactFields = Partial<Omit<Contact, 'id' | 'updated'>>;

interface Store extends EventTarget {
  find(options: object): Request<Contact[]>;
  save(contact: object): Request<void>;
  remove(contact: { id: string }): Request<void>;
}

const store = (): Store => phone<{ mozContacts: Store }>().mozContacts;

export const allContacts = async (): Promise<Contact[]> => [...(await answer(store().find({})))];
export const getContact = async (id: string): Promise<Contact | null> => (await answer(store().find({ filterBy: ['id'], filterOp: 'equals', filterValue: id })))[0] ?? null;
export const removeContact = (id: string): Promise<void> => answer(store().remove({ id })).then(() => {});

/** Saves a new contact, or, with an `id`, everything of one that is there. */
export async function saveContact(fields: ContactFields & { id?: string }): Promise<Contact> {
  const contact = new (window as unknown as { mozContact: new (fields: object) => Contact }).mozContact(fields);
  if (fields.id) contact.id = fields.id;
  await answer(store().save(contact));
  return contact;
}

/** Tells when a contact changed, wherever that was done. Returns how to stop. */
export function onContactsChange(heard: (change: { id: string; reason: 'create' | 'update' | 'remove' }) => void): () => void {
  const listener = (event: Event) => {
    const { contactID, reason } = event as unknown as { contactID: string; reason: 'create' | 'update' | 'remove' };
    heard({ id: contactID, reason });
  };
  store().addEventListener('contactchange', listener);
  return () => store().removeEventListener('contactchange', listener);
}

// ---- Names -----------------------------------------------------------------------------------------------------------

const first = (list: readonly (string | null)[] | null | undefined): string => (list?.[0] ?? '').trim();
export { first as firstOf };

/** What to call them: the name, else the company, a number or an address. */
export const nameOf = (contact: ContactFields): string =>
  [first(contact.givenName), first(contact.familyName)].filter(Boolean).join(' ') || first(contact.name) || first(contact.org) || contact.tel?.[0]?.value || contact.email?.[0]?.value || 'No name';

/** `AL` for Ada Lovelace; nothing for one without a name. */
export function initialsOf(contact: ContactFields): string {
  const parts = [first(contact.givenName), first(contact.familyName)].filter(Boolean);
  const letters = (parts.length ? parts : (first(contact.name) || first(contact.org)).split(/\s+/)).slice(0, 2).map((part) => [...part][0] ?? '');
  return letters.filter((letter) => /[\p{L}\p{N}]/u.test(letter)).join('').toUpperCase();
}

export const smallPhoto = (contact: ContactFields): Blob | null => contact.photo?.[contact.photo.length - 1] ?? null;
export const largePhoto = (contact: ContactFields): Blob | null => contact.photo?.[0] ?? null;

/** Without accents and capitals, to compare and to search. */
export const plain = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export const byName = (byLast: boolean) => {
  const key = (contact: ContactFields) => {
    const names = [first(contact.givenName), first(contact.familyName)];
    return plain((byLast ? names.reverse() : names).filter(Boolean).join(' ') || nameOf(contact));
  };
  return { key, compare: (a: ContactFields, b: ContactFields) => key(a).localeCompare(key(b)) };
};

// ---- Numbers ---------------------------------------------------------------------------------------------------------

export const digitsOf = (number: string): string => number.replace(/[^\d+*#]/g, '');

/** Whether both reach the same phone, with or without the country's and the area's digits. */
export function sameNumber(a: string, b: string): boolean {
  const [one, other] = [digitsOf(a), digitsOf(b)];
  if (one === other) return !!one;
  const shared = Math.min(one.length, other.length);
  // Short ones are services, which have to be the same.
  if (shared < 7) return false;
  const tail = one.startsWith('+') && other.startsWith('+') ? Math.max(one.length, other.length) : Math.min(shared, 7);
  return one.slice(-tail) === other.slice(-tail);
}

export interface Match {
  contact: Contact;
  number: Labelled;
}

/** Finds people by number: ask `all` once, then this for each number. */
export function finder(all: Contact[]): (number: string) => Match | null {
  const byTail = new Map<string, Match[]>();
  const tail = (number: string) => digitsOf(number).slice(-7);
  for (const contact of all) for (const number of contact.tel ?? []) byTail.set(tail(number.value), [...(byTail.get(tail(number.value)) ?? []), { contact, number }]);
  return (wanted) => {
    const near = byTail.get(tail(wanted)) ?? [];
    return near.find(({ number }) => digitsOf(number.value) === digitsOf(wanted)) ?? near.find(({ number }) => sameNumber(number.value, wanted)) ?? null;
  };
}

const LABELS: Record<string, string> = {
  mobile: 'Mobile', home: 'Home', work: 'Work', personal: 'Personal', faxHome: 'Home fax', faxOffice: 'Office fax', faxOther: 'Other fax', other: 'Other', current: 'Current', birthday: 'Birthday', anniversary: 'Anniversary',
};
/** The name of a kind of number, address or day. One the user made up is its own name. */
export const labelOf = (type: string): string => LABELS[type] ?? type;
