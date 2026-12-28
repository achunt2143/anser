import { open, settle, tap, text, texts } from '#kit/test/open.js';
import { kept } from '#kit/db.js';
import { pretendActivity, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';

import { lettersPack } from '../letters.js';
import '../views/App.js';

let phone: PretendPhone;
const person = (id: string, given: string, family: string, more: object = {}) =>
  phone.contacts.set(id, { id, givenName: [given], familyName: [family], name: [`${given} ${family}`], tel: [{ type: ['mobile'], value: `+1 555 ${id}` }], ...more });

beforeEach(async () => {
  await kept.set('order.lastname', false);
  await kept.set('ice-contacts', []);
  phone = pretendPhone();
  person('0101', 'Ada', 'Lovelace', { category: ['favorite'], email: [{ type: ['work'], value: 'ada@example.org' }], org: ['Analytical Engines'] });
  person('0102', 'Alan', 'Turing');
  person('0103', 'Émilie', 'du Châtelet');
});

const start = async () => {
  const app = open({ kind: 'Contacts.App' }, lettersPack);
  await settle(120);
  return app;
};
const names = () => texts('.people-row .rhea-item-title');
const headings = () => texts('.people-row .rhea-subheader');
const type = (label: string | RegExp, value: string) => act(async () => void fireEvent.input(screen.getByLabelText(label), { target: { value } }));
const row = (name: string) => act(async () => void fireEvent.click(screen.getAllByText(name)[0]!));

describe('Contacts', () => {
  test('lists people under their letters, favorites first, by either name', async () => {
    await start();
    expect(headings()).toEqual(['Favorites', 'A', 'E']);
    expect(names()).toEqual(['Ada Lovelace', 'Ada Lovelace', 'Alan Turing', 'Émilie du Châtelet']);
    await tap('Settings');
    await settle(60);
    await act(async () => void fireEvent.click(screen.getByRole('switch', { name: /Order by last name/ })));
    await tap('Back');
    await settle(400);
    expect(headings()).toEqual(['Favorites', 'D', 'L', 'T']);
  });

  test('finds people by the start of a word, without accents, and by number', async () => {
    await start();
    await tap('Contacts');
    await type('Search', 'emi');
    expect(names()).toEqual(['Émilie du Châtelet']);
    await type('Search', '0102');
    expect(names()).toEqual(['Alan Turing']);
    await type('Search', 'zzz');
    expect(document.body.textContent).toContain('No contacts found');
    await tap('Back');
    expect(names()).toHaveLength(4);
  });

  test('makes a contact, which shows at once', async () => {
    await start();
    await tap('Add contact');
    await settle(60);
    expect((screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement).disabled).toBe(true);
    await type('Name', 'Grace');
    await type('Last name', 'Hopper');
    await type('Phone', '555 0104');
    await tap('Done');
    await settle(450);
    const [made] = [...phone.contacts.values()].filter(({ givenName }) => (givenName as string[])[0] === 'Grace');
    expect(made).toMatchObject({ name: ['Grace Hopper'], tel: [{ type: ['mobile'], value: '555 0104' }], email: null });
    expect(names()).toContain('Grace Hopper');
  });

  test('changes one and keeps what the form does not show', async () => {
    person('0105', 'Hedy', 'Lamarr', { url: [{ type: ['home'], value: 'https://example.org' }], bday: new Date('1914-11-09T00:00:00Z') });
    await start();
    await row('Hedy Lamarr');
    await settle(60);
    expect(document.body.textContent).toContain('1914');
    await tap('Edit');
    await settle(60);
    await type('Company', 'Radio');
    await tap('Done');
    await settle(450);
    expect(phone.contacts.get('0105')).toMatchObject({ org: ['Radio'], url: [{ value: 'https://example.org' }], bday: new Date('1914-11-09T00:00:00Z'), tel: [{ value: '+1 555 0105' }] });
    expect(text('.person-company')).toBe('Radio');
  });

  test('calls, writes, and says why a call did not work', async () => {
    await start();
    await row('Alan Turing');
    await settle(60);
    await act(async () => void fireEvent.click(screen.getAllByLabelText('Call +1 555 0102')[0]!));
    await settle();
    expect(phone.dialled).toEqual(['+15550102']);
    await tap('Write to +1 555 0102');
    expect(phone.activities).toEqual([{ name: 'new', data: { type: 'websms/sms', number: '+1 555 0102' } }]);
    phone.answerCall = () => Object.assign(new Error(), { name: 'RadioNotAvailable' });
    await act(async () => void fireEvent.click(screen.getAllByLabelText('Call +1 555 0102')[0]!));
    await settle();
    expect(document.body.textContent).toContain('Airplane mode is on');
  });

  test('deletes one after asking, also as emergency contact', async () => {
    await start();
    await tap('Settings');
    await settle(60);
    await row('ICE Contact 1');
    await settle(60);
    await act(async () => void fireEvent.click(within(document.querySelector<HTMLElement>('[data-duyo-kind="Contacts.Choose"]')!).getByText('Alan Turing')));
    await settle(60);
    expect([...phone.stores.get('ice_contacts')!.values()]).toEqual([['0102']]);
    await tap('Back');
    await settle(450);
    expect(headings()[0]).toBe('ICE Contacts');
    await row('Alan Turing');
    await settle(60);
    await tap('Edit');
    await settle(60);
    await tap('Delete contact');
    await tap('Delete');
    await settle(450);
    expect(phone.contacts.has('0102')).toBe(false);
    expect([...phone.stores.get('ice_contacts')!.values()]).toEqual([[]]);
    expect(headings()[0]).toBe('Favorites');
  });

  test('puts duplicates together without losing anything', async () => {
    person('0190', 'A.', 'Lovelace', { tel: [{ type: ['home'], value: '555-0101' }, { type: ['work'], value: '555 0190' }], note: ['Poet’s daughter'] });
    phone.contacts.get('0101')!['tel'] = [{ type: ['mobile'], value: '+1 212 555 0101' }];
    phone.contacts.get('0190')!['tel'] = [{ type: ['home'], value: '212-555-0101' }, { type: ['work'], value: '555 0190' }];
    await start();
    await row('Ada Lovelace');
    await settle(60);
    await row('Find duplicate contacts');
    await settle(60);
    await tap('Merge');
    await settle(450);
    expect(phone.contacts.has('0190')).toBe(false);
    expect(phone.contacts.get('0101')).toMatchObject({ name: ['Ada Lovelace'], tel: [{ value: '+1 212 555 0101' }, { value: '555 0190' }], note: ['Poet’s daughter'], category: ['favorite'] });
  });

  test('deletes many', async () => {
    await start();
    await tap('Settings');
    await settle(60);
    await row('Delete Contacts');
    await settle(60);
    await tap('Select all');
    expect(document.body.textContent).toContain('3 selected');
    await tap('Delete');
    await settle();
    expect(document.body.textContent).toContain('Delete 3 Contacts? This cannot be undone.');
    await act(async () => void fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' })));
    await settle(450);
    expect(phone.contacts.size).toBe(0);
    expect(document.body.textContent).toContain('No contacts');
  });
});

describe('Contacts for other apps', () => {
  const asked = async (name: string, data: Record<string, unknown>) => {
    const activity = pretendActivity(name, data);
    phone.send('activity', activity);
    await start();
    return activity;
  };

  test('gives a number, asking which one if there are several', async () => {
    phone.contacts.get('0101')!['tel'] = [{ type: ['mobile'], value: '111 1111' }, { type: ['work'], value: '222 2222' }];
    const activity = await asked('pick', { type: 'webcontacts/contact' });
    expect(headings()).toEqual(['Favorites', 'A', 'E']);
    await row('Ada Lovelace');
    await tap(/222 2222/);
    await settle();
    expect(activity.answered).toEqual({ name: 'Ada Lovelace', number: '222 2222' });
  });

  test('says when somebody has no address, and stops when closed', async () => {
    const activity = await asked('pick', { type: 'webcontacts/email' });
    await row('Alan Turing');
    await settle();
    expect(document.body.textContent).toContain('This contact does not have an email address');
    await tap('OK');
    await tap('Close');
    expect(activity.answered).toBeInstanceOf(Error);
  });

  test('gives a file', async () => {
    const activity = await asked('pick', { type: ['text/vcard'] });
    await row('Alan Turing');
    await settle(20);
    const { name, blob } = activity.answered as { name: string; blob: Blob };
    expect(name).toBe('Alan_Turing.vcf');
    expect(await blob.text()).toContain('TEL;TYPE=CELL:+1 555 0102');
  });

  test('adds a contact with a number that is handed over', async () => {
    const activity = await asked('new', { type: 'webcontacts/contact', params: { tel: '555 0199' } });
    await type('Name', 'Radia');
    await tap('Done');
    await settle(60);
    expect(activity.answered).toMatchObject({ contact: { givenName: ['Radia'], tel: [{ value: '555 0199' }] } });
  });

  test('adds a number to somebody', async () => {
    const activity = await asked('update', { type: 'webcontacts/contact', params: { id: '0102', tel: '555 0199' } });
    await tap('Done');
    await settle(60);
    expect(phone.contacts.get('0102')!['tel']).toMatchObject([{ value: '+1 555 0102' }, { value: '555 0199' }]);
    expect(activity.answered).toMatchObject({ contact: { id: '0102' } });
  });

  test('brings the people of a file, and knows who is there already', async () => {
    const card = 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Turing;Alan;;;\r\nTEL;TYPE=CELL:+15550102\r\nEMAIL:alan@example.org\r\nEND:VCARD\r\n';
    await asked('open', { type: 'text/vcard', blob: new Blob([card], { type: 'text/vcard' }) });
    await settle(120);
    expect(phone.contacts.size).toBe(3);
    expect(phone.contacts.get('0102')).toMatchObject({ email: [{ value: 'alan@example.org' }] });
    expect(text('.rhea-panel .rhea-header-title')).toBe('Alan Turing');
  });
});
