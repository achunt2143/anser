import { plain, sameNumber, type Contact, type ContactFields, type Labelled } from '#kit/contacts.js';

/** Why two contacts may be the same person: the values they share. */
export interface Double {
  contact: Contact;
  shares: string[];
}

const nameKey = (contact: ContactFields): string => plain([contact.givenName?.[0], contact.familyName?.[0]].filter(Boolean).join(' ') || (contact.name?.[0] ?? '')).replace(/\s+/g, '');
const mail = (one: Labelled) => one.value.trim().toLowerCase();

/** Others with a number, an e-mail address or the full name of this one. */
export function doublesOf(contact: ContactFields & { id?: string }, all: Contact[]): Double[] {
  const name = contact.givenName?.[0] && contact.familyName?.[0] ? nameKey(contact) : '';
  const found: Double[] = [];
  for (const other of all) {
    if (other.id === contact.id) continue;
    const shares = [
      ...(other.tel ?? []).filter(({ value }) => contact.tel?.some((mine) => sameNumber(mine.value, value))).map(({ value }) => value),
      ...(other.email ?? []).filter((one) => contact.email?.some((mine) => mail(mine) === mail(one))).map(({ value }) => value),
      ...(name && nameKey(other) === name ? [other.name?.[0] ?? ''] : []),
    ];
    if (shares.length) found.push({ contact: other, shares });
  }
  return found;
}

/** One that is there already, for sure: the same name, and a number or an address in common. */
export const knownAs = (contact: ContactFields, all: Contact[]): Contact | null =>
  (nameKey(contact) && doublesOf(contact, all).find(({ contact: other, shares }) => nameKey(other) === nameKey(contact) && shares.some((shared) => shared !== other.name?.[0]))?.contact) || null;

const together = <T>(lists: Array<readonly T[] | null | undefined>, same: (a: T, b: T) => boolean): T[] => {
  const all: T[] = [];
  for (const one of lists.flatMap((list) => list ?? [])) if (!all.some((known) => same(known, one))) all.push(one);
  return all;
};
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Everything the others know that the first one does not. Its own name, company, picture and days stay. */
export function merged(master: Contact, others: ContactFields[]): ContactFields & { id: string } {
  const all: ContactFields[] = [master, ...others];
  const pick = <K extends keyof ContactFields>(field: K) => all.map((one) => one[field]).find((value) => (Array.isArray(value) ? value.length && value[0] : value)) ?? null;
  const givenName = pick('givenName') as string[] | null;
  const familyName = pick('familyName') as string[] | null;
  return {
    id: master.id,
    givenName,
    familyName,
    name: givenName || familyName ? [[givenName?.[0], familyName?.[0]].filter(Boolean).join(' ')] : (pick('name') as string[] | null),
    org: pick('org') as string[] | null,
    photo: pick('photo') as Blob[] | null,
    bday: pick('bday') as Date | null,
    anniversary: pick('anniversary') as Date | null,
    tel: together(all.map(({ tel }) => tel), (a, b) => sameNumber(a.value, b.value)),
    email: together(all.map(({ email }) => email), (a, b) => mail(a) === mail(b)),
    adr: together(all.map(({ adr }) => adr), equal),
    note: together(all.map(({ note }) => note), equal),
    url: together(all.map(({ url }) => url), equal),
    category: together(all.map(({ category }) => category), equal),
  };
}
