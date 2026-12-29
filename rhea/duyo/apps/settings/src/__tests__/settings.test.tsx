import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pretendActivity } from '#kit/pretend.js';
import { open, settle, tap, text, texts } from '#kit/test/open.js';

import { isCode, setCode } from '../passcode.js';
import { KEYBOARD, pretendSettings } from '../pretend.js';
import { isPassword } from '#kit/wifi.js';
import '../views/App.js';

let set: ReturnType<typeof pretendSettings>;
const row = (name: string) => [...document.querySelectorAll('.rhea-item')].reverse().find((one) => one.querySelector('.rhea-item-title')?.textContent === name) as HTMLElement | undefined;
const detail = (name: string) => row(name)?.querySelector('.rhea-item-detail')?.textContent ?? null;
const touch = async (name: string) => {
  await act(async () => void fireEvent.click(row(name)!));
  await settle(60);
};
const flip = (name: string) => act(async () => void fireEvent.click(named(name)));
/** The name alone, or the name and what is said below it. */
const named = (name: string) => {
  const all = screen.getAllByRole('switch');
  const title = (one: Element) => one.querySelector('.rhea-check-text')?.firstElementChild?.textContent ?? one.getAttribute('aria-label') ?? one.textContent;
  return all.filter((one) => title(one) === name).at(-1)!;
};
const isOn = (name: string) => named(name).getAttribute('aria-checked') === 'true';
const type = (name: string, value: string) => act(async () => void fireEvent.change(screen.getByLabelText(name), { target: { value } }));
const digits = async (code: string) => {
  for (const digit of code) await tap(digit);
  await settle(60);
};
const app = async (more?: Record<string, unknown>) => {
  set = pretendSettings(more);
  open({ kind: 'Settings.App' });
  await settle(40);
};
const page = async (name: string, more?: Record<string, unknown>) => {
  await app(more);
  await touch(name);
};

describe('the start page', () => {
  it('says how things are', async () => {
    await app();
    expect(['Wi-Fi', 'Cellular & Data', 'Screen Lock', 'SIM Security', 'Battery', 'Language'].map(detail)).toEqual(['Connected to Goose Pond', 'Goose Mobile', 'Enabled with no passcode', 'Disabled', '80%', 'English (US)']);
    set.wifi.enabled = false;
    act(() => set.wifi.tell('disabled'));
    act(() => set.phone.setSetting('lockscreen.passcode-lock.enabled', true));
    expect([detail('Wi-Fi'), detail('Screen Lock')]).toEqual(['Disabled', 'Enabled with passcode']);
  });

  it('switches a setting, and follows it', async () => {
    await app();
    await flip('Airplane Mode');
    expect(set.phone.settings['airplaneMode.enabled']).toBe(true);
    act(() => set.phone.setSetting('airplaneMode.enabled', false));
    expect(isOn('Airplane Mode')).toBe(false);
  });

  it('opens the page another app asks for, and goes back there', async () => {
    await app();
    const asked = pretendActivity('configure', { target: 'device', section: 'messaging' });
    await act(async () => set.phone.send('activity', asked));
    await settle(40);
    expect([...texts('h1')].at(-1)).toBe('Messaging Settings');
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Back' }).at(-1)!));
    expect(asked.answered).toBeNull();
  });

  it('shows every page without a complaint', async () => {
    await app();
    const all = texts('.rhea-item-title').filter((name) => row(name!)?.querySelector('.rhea-chevron, [data-chevron], svg') || true) as string[];
    const pages = ['Wi-Fi', 'Call Settings', 'Messaging Settings', 'Cellular & Data', 'Bluetooth', 'Internet Sharing', 'Sound', 'Display', 'Home Screens', 'Search', 'Navigation', 'Notifications', 'Date & Time', 'Language', 'Keyboards', 'Screen Lock', 'SIM Security', 'Browsing Privacy', 'Device Information', 'Storage', 'Downloads', 'Battery', 'Developer'];
    expect(pages.filter((name) => !all.includes(name))).toEqual([]);
    for (const name of pages) {
      await touch(name);
      expect(texts('h1').at(-1)).toBe(name);
    }
  });
});

describe('Device Information', () => {
  it('says which version this is, and what is not safe', async () => {
    await app();
    act(() => {
      set.phone.setSetting('deviceinfo.software', 'Anser 0.9');
      set.phone.setSetting('deviceinfo.platform_version', '153.9.0');
    });
    await touch('Device Information');
    expect(detail('Software')).toBe('Anser 0.9');
    await touch('More Information');
    expect(detail('Platform Version')).toBe('153.9.0');
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Back' }).at(-1)!));
    await settle(60);
    await touch('Safety');
    expect(texts('h1').at(-1)).toBe('Safety');
    expect(document.body.textContent).toContain('Nothing stored here is encrypted');
  });
});

describe('Wi-Fi', () => {
  it('lists each network once, the one in use first', async () => {
    await page('Wi-Fi');
    const names = [...document.querySelectorAll('.rhea-panel .rhea-item-title')].map((one) => one.textContent);
    expect(names.filter((name) => ['Goose Pond', 'Feather', 'Open Lake'].includes(name!))).toEqual(['Goose Pond', 'Feather', 'Open Lake']);
    expect([detail('Goose Pond'), detail('Feather'), detail('Open Lake')]).toEqual(['Connected', 'Secured by WPA-PSK', 'Open']);
  });

  it('asks for a password that can be one, and joins', async () => {
    await page('Wi-Fi');
    await touch('Feather');
    await type('Password', 'short');
    await tap('OK');
    expect(set.wifi.asked).toEqual([]);
    expect(screen.getByRole('dialog').textContent).toContain('at least 8 characters');
    await type('Password', 'feathers1');
    await tap('OK');
    await settle(20);
    expect(set.wifi.asked[0]).toMatchObject({ ssid: 'Feather', psk: 'feathers1', keyManagement: 'WPA-PSK' });
    expect(detail('Feather')).toBe('Connected');
  });

  it('joins an open one at once, and a hidden one by its name', async () => {
    await page('Wi-Fi');
    await touch('Open Lake');
    expect(set.wifi.asked[0]).toMatchObject({ ssid: 'Open Lake' });
    await touch('Manage Networks');
    await touch('Join Hidden Network');
    await type('SSID', 'Nest');
    await type('Password', 'feathers1');
    await tap('OK');
    await settle(20);
    expect(set.wifi.asked[1]).toMatchObject({ ssid: 'Nest', hidden: true, psk: 'feathers1', security: ['WPA-PSK'] });
  });

  it('knows what a password can be', () => {
    expect([isPassword('WEP', 'abcde'), isPassword('WEP', 'abcdef'), isPassword('WEP', '0123456789'), isPassword('WPA-EAP', 'x'), isPassword('WPA-EAP', 'x', 'me'), isPassword('', '')]).toEqual([true, false, true, false, true, true]);
  });
});

describe('the lock', () => {
  it('takes a new passcode twice, and keeps it as the lock screen reads it', async () => {
    await page('Screen Lock');
    await flip('Passcode Lock');
    await settle(40);
    await digits('1234');
    await digits('1235');
    expect(text('[role=alert]')).toContain('doesn’t match');
    expect(set.phone.settings['lockscreen.passcode-lock.enabled']).toBeFalsy();
    await digits('1234');
    await digits('1234');
    await settle(60);
    expect(set.phone.settings['lockscreen.passcode-lock.enabled']).toBe(true);
    expect([await isCode('1234'), await isCode('4321')]).toEqual([true, false]);
  });

  it('wants the passcode before it is taken away, and before a finger is learned', async () => {
    set = pretendSettings();
    await setCode('1234');
    const kept = { ...set.phone.settings };
    await page('Screen Lock', kept);
    await flip('Lock Screen');
    await settle(40);
    expect(isOn('Lock Screen')).toBe(true);
    await digits('9999');
    expect(set.phone.settings['lockscreen.enabled']).toBe(true);
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Back' }).at(-1)!));
    await settle(350);
    await tap('Add a fingerprint');
    await settle(40);
    expect(set.reader.adding).toBeNull();
    await digits('1234');
    expect(set.reader.adding).toBe(0);
    act(() => set.reader.touch(1));
    expect(detail('Finger 2') ?? row('Finger 2')).toBeTruthy();
  });

  it('forgets a finger', async () => {
    await page('Screen Lock');
    await touch('Finger 1');
    await tap('Delete');
    expect(set.reader.fingers).toEqual([]);
  });
});

describe('the SIM card', () => {
  it('is locked with its PIN, and tells the tries that are left', async () => {
    await page('SIM Security');
    await flip('SIM PIN');
    await type('PIN', '1111');
    await tap('OK');
    await settle(20);
    expect([set.card.locked, isOn('SIM PIN')]).toEqual([false, false]);
    expect(document.body.textContent).toContain('You have 2 tries left');
    await flip('SIM PIN');
    await type('PIN', '1234');
    await tap('OK');
    await settle(20);
    expect([set.card.locked, isOn('SIM PIN')]).toEqual([true, true]);
  });
});

describe('calls', () => {
  it('forwards them, and stops that', async () => {
    await page('Call Settings');
    await touch('Call Forwarding');
    expect(detail('Forward When Busy')).toBe('Voice calls to 5550111');
    await touch('Always Forward');
    await flip('Forward');
    await type('Always use this number', '555 0123');
    await tap('OK');
    await settle(20);
    expect([set.line.diverted[0], detail('Always Forward')]).toEqual(['5550123', 'Voice calls to 5550123']);
  });

  it('bars them only with the right passcode', async () => {
    await page('Call Settings');
    await touch('Call Barring');
    await flip('International');
    await type('Passcode', '1111');
    await tap('OK');
    await settle(20);
    expect([set.line.barred.has(1), isOn('International')]).toEqual([false, false]);
    await flip('International');
    await type('Passcode', '0000');
    await tap('OK');
    await settle(20);
    expect([set.line.barred.has(1), isOn('International')]).toEqual([true, true]);
  });
});

describe('data', () => {
  it('speaks of the costs once', async () => {
    await page('Cellular & Data');
    await flip('Data Connection');
    await settle(10);
    expect(set.phone.settings['ril.data.enabled']).toBeFalsy();
    await tap('Cancel');
    expect(isOn('Data Connection')).toBe(false);
    await flip('Data Connection');
    await settle(10);
    await tap('Turn ON');
    await settle(10);
    expect(set.phone.settings['ril.data.enabled']).toBe(true);
    await flip('Data Connection');
    await settle(10);
    await flip('Data Connection');
    await settle(10);
    expect(set.phone.settings['ril.data.enabled']).toBe(true);
  });

  it('knows the access points of the operator, and takes another', async () => {
    await page('Cellular & Data');
    await touch('APN Settings');
    await settle(200);
    await vi.waitFor(() => expect(screen.getByRole('radio', { name: 'Automatic' }).getAttribute('aria-checked')).toBe('true'));
    await tap('Add New APN');
    await type('APN', 'goose.net');
    await tap('OK');
    await settle(200);
    expect(set.phone.settings['ril.data.apnSettings']).toEqual([[{ apn: 'goose.net', types: ['default'] }]]);
    expect(screen.getByRole('radio', { name: 'goose.net' }).getAttribute('aria-checked')).toBe('true');
    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: 'Automatic' })));
    await settle(100);
    expect(set.phone.settings['ril.data.apnSettings']).toEqual([[]]);
  });

  it('looks for operators by hand', async () => {
    await page('Cellular & Data');
    await act(async () => void fireEvent.click(row('Operator')!));
    await settle(40);
    await flip('Automatic Selection');
    await settle(20);
    await touch('Swan');
    expect(set.line.chosen).toMatchObject({ mnc: '2' });
    expect([detail('Swan'), detail('Goose Mobile')]).toEqual(['Connected', 'Available']);
  });
});

describe('the rest', () => {
  afterEach(() => void vi.restoreAllMocks());
  beforeEach(() => void vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined));

  it('leaves one keyboard with letters', async () => {
    await page('Keyboards');
    await tap('Select Keyboards');
    await settle(40);
    await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: 'English' })));
    expect(document.body.textContent).toContain('One keyboard with letters has to stay.');
    await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: 'Deutsch' })));
    await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: 'English' })));
    await settle(10);
    expect(set.phone.settings['keyboard.enabled-layouts']).toEqual({ [KEYBOARD]: { de: true, number: true } });
  });

  it('reads a choice that was kept as text', async () => {
    await page('Display');
    expect(document.body.textContent).toContain('2 minutes');
  });

  it('takes a tone from the app that has them', async () => {
    await app();
    set.phone.answerActivity = () => ({ name: 'Honk', id: 'x:1', blob: new Blob(['x']) });
    await touch('Sound');
    await touch('Ringtones');
    expect(set.phone.activities.at(-1)).toMatchObject({ name: 'pick', data: { type: 'ringtone', allowNone: false } });
    expect([set.phone.settings['dialer.ringtone.name'], detail('Ringtones')]).toEqual(['Honk', 'Honk']);
  });

  it('sets the clock only by hand', async () => {
    await page('Date & Time');
    await settle(100);
    expect(screen.getByRole('button', { name: /^Date(?! &)/ }).hasAttribute('disabled')).toBe(true);
    await flip('Set Automatically');
    expect(screen.getByRole('button', { name: /^Date(?! &)/ }).hasAttribute('disabled')).toBe(false);
    expect(document.body.textContent).toContain('New York');
  });

  it('names the hotspot, and starts it anew', async () => {
    await page('Internet Sharing', { 'tethering.wifi.enabled': true });
    await touch('Hotspot Settings');
    await type('SSID Network Name', 'Pond');
    await tap('OK');
    await settle(20);
    expect([set.phone.settings['tethering.wifi.ssid'], set.phone.settings['tethering.wifi.enabled']]).toEqual(['Pond', false]);
    await settle(1050);
    expect(set.phone.settings['tethering.wifi.enabled']).toBe(true);
  });

  it('stops a download, and deletes one with its file', async () => {
    await app();
    set.phone.files.set('downloads/goose.png', new Blob(['x']));
    await touch('Downloads');
    await touch('pond.zip');
    await act(async () => void fireEvent.click(screen.getByText('Pause')));
    await settle(20);
    expect(set.downloads[1]!.state).toBe('stopped');
    await settle(200);
    await touch('goose.png');
    await act(async () => void fireEvent.click(screen.getByText('Delete', { selector: '[role=dialog] *' })));
    await settle(200);
    await tap('Delete');
    await settle(20);
    expect([set.phone.files.has('downloads/goose.png'), set.downloads.length, row('goose.png')]).toEqual([false, 1, undefined]);
  });
});
