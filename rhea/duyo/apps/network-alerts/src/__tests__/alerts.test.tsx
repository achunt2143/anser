import { screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { pretendPhone } from '#kit/pretend.js';
import { open, settle, tap } from '#kit/test/open.js';

import { heard, isAlert, showAgain } from '../alerts.js';
import '../views/Alert.js';

const message = (messageId: number, category: number | null = null) => ({ messageId, cdmaServiceCategory: category, serviceId: 0, body: 'Storm' });
const shown = vi.fn();
const closed = vi.fn();
const noted = vi.fn();
beforeEach(() => {
  pretendPhone({ 'cmas.enabled': [false], 'audio.volume.notification': 0 });
  for (const f of [shown, closed, noted]) f.mockReset();
  vi.stubGlobal('open', shown);
  vi.stubGlobal('close', closed);
  vi.stubGlobal('Notification', noted);
  navigator.vibrate = vi.fn(() => true);
});
afterEach(() => void vi.unstubAllGlobals());

it('knows alerts by the numbers of both kinds of network', () => {
  expect([message(4369), message(4370), message(4399), message(4400), message(1, 0x1000), message(4370, 0x2000)].map(isAlert)).toEqual([false, true, true, false, true, false]);
});

it('shows what the user wants to see, and the presidential ones always', async () => {
  await heard(message(4375));
  expect([shown.mock.calls.length, closed.mock.calls.length]).toEqual([0, 1]);
  await heard(message(4370));
  await heard(message(0, 0x1000));
  expect(shown).toHaveBeenCalledTimes(2);
  expect(shown.mock.lastCall![2]).toBe('attention');
});

it('signals and notes a new one, not one from the tray', async () => {
  location.hash = encodeURIComponent(JSON.stringify({ title: 'Emergency Alert', body: 'Storm <b>' }));
  open({ kind: 'Alerts.Alert' });
  await settle();
  expect(screen.getByText('Storm <b>')).toBeTruthy();
  expect(noted).toHaveBeenCalledWith('Emergency Alert', expect.objectContaining({ body: 'Storm <b>' }));
  expect(navigator.vibrate).toHaveBeenCalled();
  await tap('OK');
  expect(closed).toHaveBeenCalled();
  showAgain({ clicked: true, body: 'Storm', data: { title: 'Emergency Alert' } });
  location.hash = new URL(shown.mock.lastCall![0] as string, location.href).hash;
  open({ kind: 'Alerts.Alert' });
  await settle();
  expect(noted).toHaveBeenCalledOnce();
});
