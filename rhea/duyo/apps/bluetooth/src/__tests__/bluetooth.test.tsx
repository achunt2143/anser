import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { pretendActivity, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open, settle, tap, text, texts } from '#kit/test/open.js';
import { settings } from '#kit';
import { iconOf } from '#kit/bluetooth.js';

import { PretendAdapter } from '../pretend.js';
import { watchRequests } from '../requests.js';
import '../views/Pair.js';
import '../views/Settings.js';
import '../views/Transfer.js';

let phone: PretendPhone;
let adapter: PretendAdapter;
beforeEach(() => {
  phone = pretendPhone({ 'lockscreen.locked': false });
  adapter = new PretendAdapter();
  Object.assign(navigator, { mozBluetooth: { defaultAdapter: adapter } });
});
afterEach(() => void vi.unstubAllGlobals());

const row = (name: string) => screen.getByText(name, { selector: '.rhea-item-title' }).closest<HTMLElement>('.rhea-item')!;
const press = async (name: string) => {
  fireEvent.click(row(name));
  await settle(10);
};

it('knows what a device is by its class', () => {
  expect([0x240404, 0x10c, 0x20c, 0x540, 0x704, 0].map(iconOf)).toEqual(['headphones', 'computer', 'phone', 'keypad', 'watch', 'bluetooth']);
});

it('shows the devices, connects and forgets them', async () => {
  const { runtime } = open({ kind: 'Bluetooth.Settings' });
  await settle(10);
  expect(texts('.rhea-item-title')).toEqual(['Rename my device', 'Bluetooth Address', 'Feather Buds', 'Laptop', 'Watch', 'Unknown device']);
  await press('Feather Buds');
  await tap('Connect');
  await settle(10);
  expect(row('Feather Buds').textContent).toContain('Connected to media audio');
  await press('Feather Buds');
  await tap('Unpair');
  expect(adapter.paired.length).toBe(2); // it is connected: asks first
  fireEvent.click(document.querySelector('.rhea-layer-buttons [data-tone=danger]')!);
  await settle(400);
  await settle(10);
  await press('Laptop');
  expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
  await tap('Unpair');
  await settle(10);
  expect([adapter.paired.length, runtime.diagnostics]).toEqual([0, []]);
});

it('pairs a device from around, or says why not', async () => {
  open({ kind: 'Bluetooth.Settings' });
  await settle(10);
  adapter.trouble = new Error('org.bluez.Error.AuthenticationFailed');
  await press('Watch');
  expect(text('.rhea-dialog-message')).toContain('Check that the PIN is correct');
  await tap('OK');
  adapter.trouble = null;
  await press('Watch');
  expect(adapter.paired.map(({ name }) => name)).toContain('Watch');
  expect(screen.getAllByText('Watch', { selector: '.rhea-item-title' }).length).toBe(1);
});

it('is switched off and on, renamed, and is visible for two minutes only', async () => {
  open({ kind: 'Bluetooth.Settings' });
  await settle(10);
  await press('Rename my device');
  fireEvent.change(screen.getByLabelText('New name'), { target: { value: 'My phone' } });
  await tap('OK');
  expect(adapter.name).toBe('My phone');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  fireEvent.click(screen.getByRole('switch', { name: 'Visible to all' }));
  expect(adapter.discoverable).toBe(true);
  vi.advanceTimersByTime(120_000);
  vi.useRealTimers();
  expect(adapter.discoverable).toBe(false);
  fireEvent.click(screen.getByRole('switch', { name: 'Bluetooth' }));
  await settle(10);
  expect([adapter.state, document.querySelectorAll('.rhea-list').length]).toEqual(['disabled', 0]);
});

it('sends files, and turns Bluetooth on for it', async () => {
  adapter.state = 'disabled';
  phone.files.set('DCIM/a.jpg', new Blob(['picture']));
  const activity = pretendActivity('share', { blobs: [new Blob(['x']), new File(['y'], 'b.txt')], filepaths: ['DCIM/a.jpg', null] });
  open({ kind: 'Bluetooth.Transfer' });
  phone.send('activity', activity);
  await settle(10);
  await tap('Turn On');
  await settle(10);
  await press('Laptop');
  expect(activity.answered).toBe('transferred');
  expect(adapter.sent.map(([address, blob]) => [address, (blob as File).name]).sort()).toEqual([['b', 'DCIM/a.jpg'], ['b', 'b.txt']]);
});

it('asks the user about a request, once the phone is unlocked', async () => {
  const shown = vi.fn(() => ({ close: vi.fn() }));
  const noted = vi.fn(function () {
    return { close: () => {} };
  });
  vi.stubGlobal('open', shown);
  vi.stubGlobal('close', vi.fn());
  vi.stubGlobal('Notification', noted);
  await watchRequests();
  const handle = { passkey: 42, accept: vi.fn(async () => {}), reject: vi.fn(async () => {}), setPinCode: vi.fn(async () => {}) };
  await settings.set({ 'lockscreen.locked': true });
  adapter.ask('pairingconfirmationreq', { deviceName: 'Car', handle });
  await settle(10);
  expect([shown.mock.calls.length, noted.mock.calls.length]).toEqual([0, 1]);
  await settings.set({ 'lockscreen.locked': false });
  await settle(10);
  expect(shown).toHaveBeenCalledWith('/onpair.html', '_blank', 'attention');
  vi.stubGlobal('opener', window);
  open({ kind: 'Bluetooth.Pair' });
  expect([text('.rhea-code'), text('.rhea-note')?.startsWith('Car would like')]).toEqual(['000042', true]);
  await tap('Pair');
  expect(handle.accept).toHaveBeenCalled();
});

it('asks for the PIN when the device has one', async () => {
  const handle = { accept: vi.fn(), reject: vi.fn(async () => {}), setPinCode: vi.fn(async () => {}) };
  vi.stubGlobal('opener', { asking: { method: 'enterpincode', name: 'Old radio', handle } });
  vi.stubGlobal('close', vi.fn());
  open({ kind: 'Bluetooth.Pair' });
  expect(screen.getByRole('button', { name: 'Pair' }).hasAttribute('disabled')).toBe(true);
  fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '0000' } });
  await tap('Pair');
  expect(handle.setPinCode).toHaveBeenCalledWith('0000');
});
