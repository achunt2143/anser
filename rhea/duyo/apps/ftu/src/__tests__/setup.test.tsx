import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { allContacts, saveContact } from '#kit/contacts.js';
import { open, settle, tap, text, texts } from '#kit/test/open.js';

import { pretendNewPhone } from '../pretend.js';
import '../views/App.js';

type New = ReturnType<typeof pretendNewPhone>;
let set: New;
const closed = vi.fn();
beforeEach(() => {
  closed.mockReset();
  vi.stubGlobal('close', closed);
});

const begin = async (card: string, more: Record<string, unknown> = {}) => {
  set = pretendNewPhone(card, more);
  open({ kind: 'Setup.App' });
  await settle(10);
};
const title = () => text('.rhea-header-title') ?? text('h1');
const next = async (name = 'Next') => {
  await tap(name);
  await settle(5);
};
const type = (label: string | RegExp, value: string) => act(async () => void fireEvent.input(screen.getByLabelText(label), { target: { value } }));
const rows = () => texts('[data-duyo-kind="rhea.Item"]');
const alert = () => screen.getByRole('alert').textContent;
const told = () => set.phone.ports['ftucomms']!.sent.map((message) => (typeof message === 'string' ? message : (message as { hash: string }).hash));

it('asks for one thing after the other, tells the system of each, and goes', async () => {
  await begin('absent');
  expect([title(), text('.setup-hello h2')]).toEqual(['Language', 'Hello']);
  expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  await screen.findByRole('radio', { name: 'English (US)', checked: true });
  expect(told()).toEqual(['started']);
  // Without a card there is nothing to ask about its data.
  await next();
  expect(title()).toBe('Select a Network');
  expect(told()).toEqual(['started', '#languages', '#data_3g']);
  expect(set.phone.settings['wifi.enabled']).toBe(true);
  expect(texts('[data-duyo-kind="Kit.Item"] .rhea-item-title')).toEqual(['Goose Pond', 'Feather', 'Open Lake']);
  expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('Step 3 of 6');
  expect(document.querySelector<HTMLElement>('.setup-progress > *')!.style.width).toMatch(/^42\.8/);
  await next();
  expect(title()).toBe('Date & Time');
  await waitFor(() => expect(text('[data-duyo-kind="Kit.Zone"]')).toContain('New York'));
  expect(set.phone.settings['time.timezone']).toBe('America/New_York');
  await next();
  expect(title()).toBe('Geolocation');
  await act(async () => void fireEvent.click(screen.getByRole('switch', { name: 'Enable Geolocation' })));
  expect(set.phone.settings['geolocation.enabled']).toBe(false);
  await tap('Back');
  expect(title()).toBe('Date & Time');
  await next();
  await next();
  expect(title()).toBe('Import Contacts');
  await next();
  screen.getByRole('heading', { name: 'You’re all set' });
  expect(text('.setup-safety')).toContain('not encrypted');
  expect(told()).toEqual(['started', '#languages', '#data_3g', '#wifi', '#date_and_time', '#geolocation', '#import_contacts', 'done']);
  expect(closed).not.toHaveBeenCalled();
  await tap('Get started');
  expect(closed).toHaveBeenCalledOnce();
});

it('opens the SIM card with its PIN, and then asks about its data', async () => {
  await begin('pinRequired');
  await next();
  expect(title()).toBe('Enter PIN code');
  expect(document.body.textContent).toContain('3 tries left.');
  await next('OK');
  expect(alert()).toBe('PIN must have between 4 and 8 characters.');
  await type('Type your PIN code', '9999');
  expect(screen.queryByRole('alert')).toBeNull();
  await next('OK');
  expect(alert()).toBe('The PIN was incorrect. You have 2 tries left to enter the correct code before locking the SIM card.');
  expect(screen.getByLabelText<HTMLInputElement>('Type your PIN code').value).toBe('');
  await type('Type your PIN code', '1234');
  await next('OK');
  expect([title(), set.card.cardState]).toEqual(['Cellular Data', 'ready']);
  await act(async () => void fireEvent.click(screen.getByRole('switch', { name: 'Enable Data' })));
  expect(set.phone.settings['ril.data.enabled']).toBe(true);
  // Back leads past the code, which is not asked for twice.
  await tap('Back');
  expect(title()).toBe('Language');
  await next();
  expect(title()).toBe('Cellular Data');
});

it('asks for the PUK and a new PIN after the last wrong PIN', async () => {
  await begin('pinRequired');
  set.card.tries = 1;
  await next();
  expect(document.body.textContent).toContain('Last try.');
  await type('Type your PIN code', '0000');
  await next('OK');
  expect([alert(), document.body.textContent!.includes('10 tries left.')]).toEqual(['The PIN was incorrect.', true]);
  await type('PUK code', '12345678');
  await type(/^Create new PIN/, '4321');
  await type('Confirm new PIN', '4322');
  await next('OK');
  expect(alert()).toBe('PINs don’t match');
  await type('Confirm new PIN', '4321');
  await next('OK');
  expect([title(), set.card.pin]).toEqual(['Cellular Data', '4321']);
});

it('leaves a locked card alone when told to, and asks when one turns up late', async () => {
  await begin('unknown');
  await next();
  expect(title()).toBe('Select a Network');
  // The radio starts only after the first step, and the card with it.
  act(() => set.card.to('networkLocked'));
  await next();
  expect(title()).toBe('Enter NCK code');
  await tap('Skip');
  expect(title()).toBe('Date & Time');
  await next();
  await next();
  expect(document.body.textContent).toContain('Insert or unlock your SIM card');
});

it('knows the time zone from the mobile network', async () => {
  await begin('ready');
  Object.assign(set.line.voice, { connected: true, network: { longName: 'Gans', mcc: '204', mnc: '4' } });
  await act(async () => void set.line.dispatchEvent(new Event('voicechange')));
  await waitFor(() => expect(set.phone.settings['time.timezone']).toBe('Europe/Amsterdam'));
  await next();
  await next();
  await next();
  expect(title()).toBe('Geolocation');
});

it('joins a network whose name nobody hears', async () => {
  await begin('absent');
  await next();
  await tap('Join Hidden Network');
  await type('SSID', 'Nest');
  await type('Password', 'feathers1');
  await tap('OK');
  await settle();
  expect(set.wifi.asked[0]).toMatchObject({ ssid: 'Nest', hidden: true, psk: 'feathers1' });
});

it('brings contacts from the SIM card and from files, once', async () => {
  await begin('ready');
  await saveContact({ name: ['Greta Greylag'], givenName: ['Greta'], familyName: ['Greylag'], tel: [{ value: '5550123' }] });
  for (let i = 0; i < 5; i++) await next();
  expect(title()).toBe('Import Contacts');
  await tap(/^SIM card/);
  await waitFor(() => expect(rows()[0]).toContain('Imported'));
  expect(rows()).toEqual(['SIM cardImported 2 contacts', 'Memory cardContacts from its .vcf files']);
  // What is there already is not brought a second time.
  expect(screen.queryByRole('button', { name: /^SIM card/ })).toBeNull();
  await tap(/^Memory card/);
  await waitFor(() => expect(rows()[1]).toContain('Imported one contact'));
  const all = (await allContacts()).filter(({ name }) => ['Greta Greylag', 'Pond', 'Gus Gander'].includes(name?.[0] ?? ''));
  expect(all.map(({ name, tel }) => [name![0], tel!.length]).sort()).toEqual([['Greta Greylag', 1], ['Gus Gander', 1], ['Pond', 1]]);
});

it('says only that all went well after an update', async () => {
  await begin('absent', { 'deviceinfo.os': '2.6', 'deviceinfo.previous_os': '2.5' });
  await screen.findByRole('heading', { name: 'You’re up to date' });
  expect(document.querySelector<HTMLElement>('.setup-safety')!.style.display).toBe('none');
  expect(told().at(-1)).toBe('done');
});
