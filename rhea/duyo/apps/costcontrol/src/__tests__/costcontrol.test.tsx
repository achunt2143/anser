import type { Component } from '@duyojs/duyo';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { open, settle, tap } from '#kit/test/open.js';

import { usagePack } from '../chart.js';
import { computeNextReset, formatBytes, smartRound, telephonyMinutes } from '../format.js';
import { operatorFor } from '../operators.js';
import { installPretendUsage, type PretendUsageWorld } from '../pretend.js';
import { loadSettings } from '../store.js';
import '../views/App.js';
import '../views/Widget.js';

interface RecordedNotice {
  title: string;
  options: NotificationOptions;
}

let world: PretendUsageWorld;
let apps: Component[] = [];
const notices: RecordedNotice[] = [];

class FakeNotification extends EventTarget {
  constructor(title: string, options: NotificationOptions = {}) {
    super();
    notices.push({ title, options });
  }
  close() {}
}

const openUsage = async () => {
  const result = open({ kind: 'Usage.App' }, usagePack);
  apps.push(result.app);
  await settle(40);
  return result;
};

const openWidget = async () => {
  const result = open({ kind: 'Usage.Widget' });
  apps.push(result.app);
  await settle(40);
  return result;
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00') });
  notices.length = 0;
  vi.stubGlobal('Notification', FakeNotification);
  world = await installPretendUsage({}, true);
});

afterEach(() => {
  for (const app of apps) app.destroy();
  apps = [];
  location.hash = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('operators and formatting', () => {
  it('recognises Vivo and Movistar MCC/MNC pairs, formats data units, and clamps monthly reset dates', () => {
    expect(operatorFor('724', '6')?.provider).toBe('Vivo');
    expect(operatorFor('732', '123')?.currency).toBe('$');
    expect(operatorFor('716', '06')?.currency).toBe('S/.');
    expect(operatorFor('310', '260')).toBeNull();

    expect(formatBytes(512)).toBe('512.00 B');
    expect(formatBytes(45_600)).toBe('45.60 KB');
    expect(formatBytes(260_000_000)).toBe('260.00 MB');
    expect(smartRound(1_500_000_000)).toEqual(['1.50', 'GB']);
    expect(telephonyMinutes(61_000)).toBe(2);

    // Jan 31 with monthly reset day 30 -> Feb 28 (non-leap year 2026)
    const reset = computeNextReset('monthly', 30, new Date('2026-01-31T10:00:00'));
    expect([reset?.getFullYear(), reset?.getMonth(), reset?.getDate()]).toEqual([2026, 1, 28]);
  });
});

describe('SIM states and first-time setup', () => {
  it('shows Airplane Mode, Locked SIM and No SIM states, and recovers when ready', async () => {
    world = await installPretendUsage({ airplane: true }, true);
    const { runtime } = await openUsage();
    expect(runtime.diagnostics).toEqual([]);
    expect(screen.getByText('Airplane Mode')).toBeTruthy();

    await act(async () => world.phone.setSetting('airplaneMode.status', 'disabled'));
    await settle(40);
    expect(screen.getByText('R$24.50')).toBeTruthy();

    for (const app of apps.splice(0)) app.destroy();
    world = await installPretendUsage({ cardState: 'pinRequired', seedSettings: null }, true);
    await openUsage();
    expect(screen.getByText('Locked SIM card')).toBeTruthy();

    for (const app of apps.splice(0)) app.destroy();
    world = await installPretendUsage({ iccId: null, seedSettings: null }, true);
    await openUsage();
    expect(screen.getByText('No SIM card')).toBeTruthy();
  });

  it('completes the First Time Experience for a prepaid carrier SIM', async () => {
    world = await installPretendUsage({ seedSettings: { fte: true } }, true);
    await openUsage();
    expect(screen.getByText(/Save money by keeping track of your phone and internet usage/)).toBeTruthy();

    await tap('Next');
    await settle(20);
    expect(screen.getByText('Type of Contract')).toBeTruthy();

    await tap('Next');
    await settle(20);
    expect(screen.getByText('Low Balance Alert')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/When balance is below/), { target: { value: '10' } });

    await tap('Next');
    await settle(20);
    expect(screen.getByText('Data Report and Alert')).toBeTruthy();

    await tap('Let’s go!');
    await settle(50);
    const saved = await loadSettings(world.iccId);
    expect([saved.fte, saved.plantype, saved.lowLimitThreshold]).toEqual([false, 'prepaid', 10]);
    expect(screen.getByRole('tab', { name: 'Balance' })).toBeTruthy();
  });
});

describe('prepaid balance, top-up, postpaid telephony, and internet usage', () => {
  it('requests balance updates, parses operator SMS replies, warns on low credit, dials USSD, and sends top-up codes', async () => {
    world.phone.answerActivity = () => null;
    await openUsage();
    expect(screen.getByText('R$24.50')).toBeTruthy();

    // Force manual balance update -> sends OWD query SMS to 4850 and deletes it
    await tap('Update');
    await settle(60);
    expect(screen.getByText('Updating…')).toBeTruthy();

    // Operator replies with low balance R$2.40 (< threshold 5) -> updates balance and posts Low balance notice
    await act(async () => {
      world.phone.receive('4850', '202612291015000111001022.40');
    });
    await settle(50);
    expect(screen.getByText('R$2.40')).toBeTruthy();
    expect(notices.some((n) => n.title === 'Low balance' && String(n.options.body).includes('R$2.40'))).toBe(true);

    // USSD top-up dials *321#
    await tap('Open top-up menu');
    expect(world.phone.activities).toContainEqual({
      name: 'dial',
      data: { type: 'webtelephony/number', number: '*321#' },
    });

    // Top-up with scratch card code -> sends SMS to 7000 and handles confirmation reply
    await tap('Use top-up code');
    await settle(45);
    fireEvent.change(screen.getByLabelText('Top-up code'), { target: { value: '987654321' } });
    await tap('Send');
    await settle(60);
    expect((await loadSettings(world.iccId)).waitingForTopUp).not.toBeNull();

    await act(async () => {
      world.phone.receive('7000', 'Voce recarregou R$ 20.00');
    });
    await settle(40);
    expect((await loadSettings(world.iccId)).waitingForTopUp).toBeNull();
  });

  it('shows data chart, per-app breakdown with residual Others, app detail page, and resets mobile data in Settings', async () => {
    await openUsage();
    fireEvent.click(screen.getByRole('tab', { name: 'Internet' }));
    await settle(30);

    // 260 MB total mobile: Browser 145 MB, Music 65 MB, E-Mail 26 MB, residual Others 24 MB
    expect(screen.getByText('260.00 MB')).toBeTruthy();
    expect(screen.getByText('Browser')).toBeTruthy();
    expect(screen.getByText('145.00 MB')).toBeTruthy();
    expect(screen.getByText('Music')).toBeTruthy();
    expect(screen.getByText('Others')).toBeTruthy();
    expect(screen.getByText('24.00 MB')).toBeTruthy();

    // Tap Browser to open per-app detail chart
    fireEvent.click(screen.getByText('Browser'));
    await settle(45);
    expect(screen.getByText('145.00 MB of data used this month')).toBeTruthy();
    await tap('Back');
    await settle(45);

    // Open Settings, set data limit to 2 GB (syncing network alarm), and reset all data usage
    await tap('Settings');
    await settle(45);
    fireEvent.change(screen.getByLabelText('When use is above'), { target: { value: '750' } });
    await settle(30);
    expect([...world.alarms.values()].some((a) => a.threshold === 750_000_000)).toBe(true);

    await tap('Reset data usage');
    await settle(30);
    fireEvent.click(screen.getByRole('button', { name: 'Reset mobile & Wi-Fi data' }));
    await settle(200);
    await tap('Yes');
    await settle(200);
    expect(world.cleared).toContain(world.iccId);
    await tap('Done');
    await settle(45);
  });

  it('tracks outgoing calls and SMS segments in Postpaid mode and renders the tray widget', async () => {
    world = await installPretendUsage({ seedSettings: { fte: false, plantype: 'postpaid' } }, true);
    await openUsage();
    expect(screen.getByText('18 min.')).toBeTruthy();
    expect(screen.getByText('14 SMS')).toBeTruthy();

    await act(async () => {
      world.phone.send('telephony-call-ended', { direction: 'outgoing', duration: 90_000 });
      world.phone.send('sms-sent', { receiver: '+15550101', body: 'Hello from Usage' });
    });
    await settle(50);
    expect(screen.getByText('20 min.')).toBeTruthy();
    expect(screen.getByText('15 SMS')).toBeTruthy();

    for (const app of apps.splice(0)) app.destroy();
    world.phone.answerActivity = () => null;
    await openWidget();
    expect(screen.getByText(/Data Limit/)).toBeTruthy();
    expect(location.hash).toMatch(/^#updateDone#/);
    fireEvent.click(screen.getByText(/Data Limit/));
    expect(world.phone.activities).toContainEqual({ name: 'costcontrol/data_usage', data: {} });
  });
});
