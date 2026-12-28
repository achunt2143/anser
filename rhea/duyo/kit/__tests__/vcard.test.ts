import type { Contact } from '#kit/contacts.js';
import { describe, expect, test } from 'vitest';

import { readVcards, writeVcards } from '#kit/vcard.js';

const card = (...lines: string[]) => ['BEGIN:VCARD', ...lines, 'END:VCARD'].join('\r\n');

describe('vCards', () => {
  test('reads 2.1 with its own way of writing letters', () => {
    const [one] = readVcards(card('VERSION:2.1', 'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:du Ch=C3=A2telet;=C3=89milie;;;', 'TEL;CELL;PREF:555 1', 'TEL;WORK;FAX:555 2', 'NOTE;ENCODING=QUOTED-PRINTABLE:one =\r\ntwo'));
    expect(one).toMatchObject({ givenName: ['Émilie'], familyName: ['du Châtelet'], name: ['Émilie du Châtelet'], tel: [{ type: ['mobile'], value: '555 1' }, { type: ['faxOffice'], value: '555 2' }], note: ['one two'] });
  });

  test('reads 3.0 and 4.0: groups, folded lines, escaped signs, days', () => {
    const [one, two] = readVcards(
      `${card('VERSION:3.0', 'N:Lovelace;Ada;;;', 'item1.EMAIL;type=INTERNET;type=HOME:ada@exa', ' mple.org', 'ORG:Engines\\, Ltd;Weaving', 'ADR;TYPE=home:;;12 St James\\; Square;London;;SW1;UK', 'BDAY:18151210')}\n${card('VERSION:4.0', 'FN:Alan', 'TEL;VALUE=uri;TYPE="voice,home":tel:+44-1', 'BDAY:1912-06-23')}`,
    );
    expect(one).toMatchObject({ email: [{ type: ['home'], value: 'ada@example.org' }], org: ['Engines, Ltd, Weaving'], adr: [{ type: ['home'], streetAddress: '12 St James; Square', locality: 'London', postalCode: 'SW1', countryName: 'UK' }], bday: new Date('1815-12-10T00:00:00Z') });
    expect(two).toMatchObject({ name: ['Alan'], givenName: ['Alan'], tel: [{ type: ['home'], value: '+44-1' }], bday: new Date('1912-06-23T00:00:00Z') });
  });

  test('skips what is no contact', () => {
    expect(readVcards('hello\nBEGIN:VCARD\nVERSION:3.0\nEND:VCARD')).toEqual([]);
  });

  test('writes what it reads, also a picture', async () => {
    const photo = new Blob([Uint8Array.from({ length: 300 }, (_, i) => i % 256)], { type: 'image/png' });
    const contact = { id: '1', givenName: ['Ada, Countess'], familyName: ['Lovelace'], name: ['Ada, Countess Lovelace'], tel: [{ type: ['faxHome'], value: '1' }], email: null, adr: [{ type: ['work'], streetAddress: 'A;B\nC' }], note: ['x\ny; z'], bday: new Date('1815-12-10T00:00:00Z'), photo: [photo], category: ['favorite'] } as unknown as Contact;
    const file = await writeVcards([contact]);
    expect(file.name).toBe('Ada_Countess_Lovelace.vcf');
    const text = await file.text();
    expect(Math.max(...text.split('\r\n').map((line) => line.length))).toBeLessThanOrEqual(75);
    const [back] = readVcards(text);
    expect(back).toMatchObject({ givenName: ['Ada, Countess'], tel: [{ type: ['faxHome'], value: '1' }], adr: [{ type: ['work'], streetAddress: 'A;B\nC' }], note: ['x\ny; z'], bday: new Date('1815-12-10T00:00:00Z'), category: ['favorite'] });
    expect(back!.photo![0]).toMatchObject({ size: 300, type: 'image/png' });
  });
});
