import { allContacts, saveContact, type Contact, type ContactFields } from '#kit/contacts.js';

import { knownAs, merged } from './duplicates.js';
import { withSmallOne } from './photo.js';

/** Saves them all. Somebody who is there already gets what is new instead of a second contact. */
export async function importAll(some: ContactFields[]): Promise<Contact[]> {
  const all: Contact[] = await allContacts();
  const saved: Contact[] = [];
  for (const fields of some) {
    const photo = fields.photo?.[0] ? await withSmallOne(fields.photo[0]).catch(() => null) : null;
    const known = knownAs(fields, all);
    const one = await saveContact(known ? merged(known, [{ ...fields, photo }]) : { ...fields, photo });
    if (known) all.splice(all.indexOf(known), 1, one);
    else all.push(one);
    saved.push(one);
  }
  return saved;
}
