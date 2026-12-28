import { open, settle, tap, text, texts } from '#kit/test/open.js';
import { keysPack } from '#kit/calls/keys.js';
import { pretendActivity, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { lettersPack } from '../../contacts/letters.js';
import { addCall, allGroups, deleteGroups, lastDialled, missed } from '../log.js';
import '../views/App.js';

let phone: PretendPhone;
let windows: string[];
let notes: Array<{ title: string; body: string; data: unknown; closed: boolean; click: () => void }>;

beforeEach(async () => {
  await deleteGroups(await allGroups());
  phone = pretendPhone();
  phone.contacts.set('1', { id: '1', givenName: ['Ada'], familyName: ['Lovelace'], name: ['Ada Lovelace'], tel: [{ type: ['mobile'], value: '+1 555 0101' }] });
  phone.contacts.set('2', { id: '2', givenName: ['Alan'], familyName: ['Turing'], name: ['Alan Turing'], tel: [{ type: ['work'], value: '+1 555 0102' }] });
  windows = [];
  vi.spyOn(window, 'open').mockImplementation((url) => (windows.push(String(url)), { closed: false } as Window));
  notes = [];
  vi.stubGlobal(
    'Notification',
    class {
      static get = () => Promise.resolve(notes.filter(({ closed }) => !closed));
      closed = false;
      click = () => {};
      body: string;
      data: unknown;
      constructor(readonly title: string, options: { body: string; data: unknown }) {
        this.body = options.body;
        this.data = options.data;
        notes.push(this);
      }
      addEventListener(_type: string, heard: () => void) {
        this.click = heard;
      }
      close() {
        this.closed = true;
      }
    },
  );
});
afterEach(() => void vi.unstubAllGlobals());

const start = async () => {
  const app = open({ kind: 'Phone.App' }, keysPack, lettersPack);
  await settle(120);
  return app;
};
const dial = async (keys: string) => {
  for (const key of keys) await tap(({ '*': 'star', '#': 'hash' })[key] ?? key);
};
const number = () => screen.getByRole('textbox', { name: 'Number' }).textContent;
const tab = (name: string) => act(async () => void fireEvent.click(screen.getByRole('tab', { name })));
const hold = async (name: string) => {
  const key = screen.getByRole('button', { name });
  await act(async () => void fireEvent.pointerDown(key));
  await settle(450);
  await act(async () => void fireEvent.pointerUp(key));
};

describe('Phone', () => {
  test('dials what is typed, and opens the window of the calls', async () => {
    await start();
    await dial('5550199');
    expect(number()).toBe('5550199');
    await tap('Delete');
    expect(number()).toBe('555019');
    await tap('Call');
    await settle(20);
    expect(phone.dialled).toEqual(['555019']);
    expect(windows).toEqual(['/dialer/oncall.html']);
    expect(number()).toBe('');
  });

  test('opens one window for a call, though its message comes while the window opens', async () => {
    vi.mocked(window.open).mockImplementation((url) => {
      windows.push(String(url));
      if (windows.length < 3) phone.send('telephony-new-call', {});
      return { closed: false } as Window;
    });
    await start();
    await act(async () => void phone.ring('1'));
    expect(windows).toHaveLength(1);
  });

  test('puts digits where the mark is; a long press is +, a pause, or the voicemail', async () => {
    phone.settings['ril.iccInfo.mbdn'] = '321';
    await start();
    await hold('0');
    await dial('49');
    await hold('star');
    expect(number()).toBe('+49,');
    await act(async () => void fireEvent.click(screen.getByText('4', { selector: '.dialled span' })));
    await dial('1');
    expect(number()).toBe('+149,');
    await act(async () => void fireEvent.contextMenu(screen.getByRole('button', { name: 'Delete' })));
    expect(number()).toBe('');
    await hold('1');
    await settle(20);
    expect(phone.dialled).toEqual(['321']);
  });

  test('knows whose number it may be', async () => {
    await start();
    await dial('0102');
    expect(text('.keypad-found')).toContain('Alan Turing');
    await tap('Delete');
    expect(text('.keypad-found')).toContain('2');
    await act(async () => void fireEvent.click(document.querySelector('.keypad-found')!));
    await settle(30);
    expect(screen.getByText('2 matches for “010”')).toBeTruthy();
    await tap(/Ada Lovelace, Mobile/);
    await settle(20);
    expect(phone.dialled).toEqual(['+15550101']);
  });

  test('brings the last number back, and says why a call does not work', async () => {
    await addCall({ number: '777', direction: 'outgoing', duration: 0, serviceId: 0 });
    await start();
    await tap('Call');
    await settle(30);
    expect(number()).toBe('777');
    phone.answerCall = () => Object.assign(new Error(), { name: 'RadioNotAvailable' });
    await tap('Call');
    await settle(30);
    expect(screen.getByRole('dialog', { name: 'Airplane mode is on' })).toBeTruthy();
    expect(number()).toBe('777');
  });

  test('shows what the network says to a code, and answers its menus', async () => {
    const sent: string[] = [];
    phone.answerCall = (code) => ({ result: Promise.resolve(code === '*#06#' ? { success: true, serviceCode: 'scImei', statusMessage: '4901' } : { success: true, serviceCode: 'scUssd', statusMessage: null }) });
    await start();
    await dial('*#06#');
    await settle(20);
    expect(screen.getByRole('dialog', { name: 'IMEI' }).textContent).toContain('4901');
    await tap('OK');
    await settle(300);
    await act(async () => phone.send('ussd-received', { message: '1 Balance 2 Offers', session: { send: (answer: string) => (sent.push(answer), Promise.resolve()), cancel: () => Promise.resolve() } }));
    await act(async () => void fireEvent.input(screen.getByLabelText('Type your response'), { target: { value: '1' } }));
    await tap('Send');
    await settle(20);
    expect(sent).toEqual(['1']);
    await act(async () => phone.send('ussd-received', { message: 'Your balance is 5', session: null }));
    expect(screen.getByRole('dialog', { name: 'Anser' }).textContent).toContain('Your balance is 5');
  });

  test('keeps the calls by day, and tells of a missed one until the log is seen', async () => {
    await start();
    await act(async () => {
      phone.send('telephony-call-ended', { number: '+15550101', direction: 'incoming', duration: 0, serviceId: 0 });
      phone.send('telephony-call-ended', { number: '', direction: 'incoming', duration: 0, serviceId: 0, hangUpLocal: true });
    });
    await settle(120);
    expect(notes.map(({ title, body }) => `${title}: ${body}`)).toEqual(['Missed call: From Ada Lovelace']);
    await act(async () => phone.send('telephony-call-ended', { number: '555', direction: 'outgoing', duration: 65_000, serviceId: 0 }));
    await tab('Call log');
    await settle(60);
    expect(notes[0]!.closed).toBe(true);
    expect(texts('.call-row .rhea-subheader')).toEqual(['Today']);
    expect(texts('.call-row .rhea-item-title').sort()).toEqual(['555', 'Ada Lovelace', 'Withheld number']);
    await tab('Missed');
    expect(texts('.call-row .rhea-item-title').sort()).toEqual(['Ada Lovelace', 'Withheld number']);
    await tab('All');
    await tap('About the call with 555');
    await settle(60);
    expect(document.body.textContent).toContain('1 min 5 s');
    expect(document.body.textContent).toContain('Create new contact');
  });

  test('deletes the calls that are ticked', async () => {
    for (const one of ['1', '2', '3']) await addCall({ number: `55${one}`, direction: 'outgoing', duration: 0, serviceId: 0 });
    await start();
    await tab('Call log');
    await settle(60);
    await tap('Select calls');
    await act(async () => void fireEvent.click(screen.getByText('551')));
    await act(async () => void fireEvent.click(screen.getByText('553')));
    expect(phone.dialled).toEqual([]);
    await tap('Delete');
    await act(async () => void fireEvent.click(screen.getByRole('dialog', { name: 'Clear selected calls?' }).querySelector('[data-tone=danger]')!));
    await settle(60);
    expect(texts('.call-row .rhea-item-title')).toEqual(['552']);
  });

  test('takes a number from another app, and a command from a car', async () => {
    await addCall({ number: '111', direction: 'outgoing', duration: 0, serviceId: 0 }, false, Date.now() - 5000);
    await addCall({ number: '222', direction: 'outgoing', duration: 0, serviceId: 0 });
    phone.send('activity', pretendActivity('dial', { type: 'webtelephony/number', number: '0800 1' }));
    await start();
    expect(number()).toBe('0800 1');
    for (const command of ['BLDN', 'ATD>2', 'ATD333']) {
      await act(async () => phone.send('bluetooth-dialer-command', { command }));
      await settle(30);
    }
    expect(phone.dialled).toEqual(['222', '111', '333']);
    await act(async () => [...phone.line.calls].forEach((call) => void call.hangUp()));
    const caller = phone.ring('444');
    await act(async () => phone.send('bluetooth-dialer-command', { command: 'ATA' }));
    expect(caller.state).toBe('connected');
    await act(async () => phone.send('bluetooth-dialer-command', { command: 'VTS=5' }));
    expect(phone.line.tones).toBe('5');
    await act(async () => phone.send('bluetooth-dialer-command', { command: 'CHUP' }));
    expect(caller.state).toBe('disconnected');
  });

  test('has the people as its second page', async () => {
    await start();
    await tab('Contacts');
    await settle(150);
    expect(texts('.people-row .rhea-item-title')).toEqual(['Ada Lovelace', 'Alan Turing']);
  });
});

describe('The call log', () => {
  test('puts calls of a day with one number together, and keeps answered ones apart', async () => {
    const at = new Date(2026, 5, 1, 12).getTime();
    await addCall({ number: '1', direction: 'incoming', duration: 0, serviceId: 0 }, false, at);
    await addCall({ number: '1', direction: 'incoming', duration: 0, serviceId: 0 }, false, at + 1000);
    await addCall({ number: '1', direction: 'incoming', duration: 5000, serviceId: 0 }, false, at + 9000);
    await addCall({ number: '1', direction: 'outgoing', duration: 0, serviceId: 0 }, false, at + 10_000);
    const groups = await allGroups();
    expect(groups.map((group) => [group.id.slice(2).join(), group.retryCount, missed(group)])).toEqual([['dialing', 1, false], ['incoming,connected', 1, false], ['incoming', 2, true]]);
    expect(groups[2]!.calls.map(({ date }) => date - at)).toEqual([1000, 0]);
    expect(await lastDialled()).toBe('1');
    expect(await lastDialled(2)).toBe(null);
  });
});
