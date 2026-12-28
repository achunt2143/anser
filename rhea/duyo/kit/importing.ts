import { allContacts, saveContact, type Contact, type ContactFields } from './contacts.js';

import { card } from './mobile.js';
import { answer, files } from './phone.js';
import { readVcards } from './vcard.js';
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

/** All that is in the files with contacts on the memory card. Null: there is no such file. */
export async function importFromFiles(): Promise<Contact[] | null> {
  const found = (await files('sdcard')).filter(({ name }) => /\.(vcf|vcard)$/i.test(name));
  if (!found.length) return null;
  return importAll((await Promise.all(found.map(async (file) => readVcards(await file.text())))).flat());
}

/** What the SIM card keeps. It knows one name for each, in which the first word is the given name. */
export async function importFromSim(): Promise<Contact[]> {
  const some = await answer(card()!.readContacts('adn'));
  return importAll(
    some
      .map(({ name, tel }) => ({ words: (name?.[0] ?? '').trim().split(/\s+/), numbers: (tel ?? []).filter(({ value }) => value?.trim()) }))
      .filter(({ words, numbers }) => words[0] || numbers.length)
      .map(({ words: [given = '', ...family], numbers }) => ({
        name: [[given, ...family].join(' ')],
        givenName: given ? [given] : null,
        familyName: family.length ? [family.join(' ')] : null,
        tel: numbers.map(({ value }) => ({ type: ['other'], value })),
        category: ['sim'],
      })),
  );
}
