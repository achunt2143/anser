import type { Component } from '@duyojs/duyo';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open, settle, tap, text } from '#kit/test/open.js';

import { hmacSha1Hex, isDocumentValid } from '../auth.js';
import { clearMessages, db, putMessage, resetDbConnection, retrieveMessage } from '../db.js';
import { setWhiteList } from '../manager.js';
import { parseMessage, parseProvisioningDoc } from '../parse.js';
import { SAMPLE_CP_XML, sampleCpMessage, sampleSiMessage } from '../pretend.js';
import '../views/App.js';

interface NoteCall {
  title: string;
  options: NotificationOptions;
  closed: boolean;
  click(): void;
}

let phone: PretendPhone;
let apps: Component[] = [];
const notices: NoteCall[] = [];
const closed = vi.fn();

class FakeNotification extends EventTarget {
  static instances = notices;
  closed = false;
  title: string;
  options: NotificationOptions;
  constructor(title: string, options: NotificationOptions = {}) {
    super();
    this.title = title;
    this.options = options;
    const record: NoteCall = {
      title,
      options,
      closed: false,
      click: () => void this.dispatchEvent(new Event('click')),
    };
    this.addEventListener('close', () => {
      this.closed = true;
      record.closed = true;
    });
    notices.push(record);
  }
  close() {
    this.dispatchEvent(new Event('close'));
  }
}

const wappush = async () => {
  const result = open({ kind: 'WapPush.App' });
  apps.push(result.app);
  await settle(20);
  return result;
};

beforeEach(async () => {
  phone = pretendPhone({
    'wap.push.enabled': true,
    'operatorvariant.mcc': ['310'],
    'operatorvariant.mnc': ['260'],
  });
  notices.length = 0;
  closed.mockReset();
  setWhiteList([]);
  vi.stubGlobal('Notification', FakeNotification);
  vi.stubGlobal('close', closed);
  Object.defineProperty(document, 'hidden', { value: false, configurable: true });
  await db();
  await clearMessages();
});

afterEach(async () => {
  for (const app of apps) app.destroy();
  apps = [];
  setWhiteList([]);
  await clearMessages();
  await resetDbConnection();
  vi.unstubAllGlobals();
});

describe('parsing and authentication', () => {
  it('parses SI, SL and OMA CP documents, and drops malformed or unauthenticated ones', () => {
    const si = parseMessage(
      {
        sender: '800555',
        contentType: 'text/vnd.wap.si',
        content: '<si><indication href="https://example.org/bill" created="2026-12-28T10:00:00Z">Bill ready</indication></si>',
      },
      1000,
    );
    expect(si).toMatchObject({
      type: 'text/vnd.wap.si',
      sender: '800555',
      href: 'https://example.org/bill',
      id: 'https://example.org/bill',
      action: 'signal-medium',
      text: 'Bill ready',
      timestamp: '1000',
    });

    // delete without si-id is malformed per WAP-167 6.2
    expect(
      parseMessage({
        sender: '800555',
        contentType: 'text/vnd.wap.si',
        content: '<si><indication action="delete">Gone</indication></si>',
      }),
    ).toBeNull();

    const sl = parseMessage({
      sender: '800555',
      contentType: 'text/vnd.wap.sl',
      content: '<sl href="https://example.org/start"/>',
    });
    expect(sl).toMatchObject({ type: 'text/vnd.wap.sl', href: 'https://example.org/start', action: 'execute-low' });

    expect(parseMessage({ sender: 'Carrier', contentType: 'text/vnd.wap.connectivity-xml', content: SAMPLE_CP_XML })).toBeNull();
    expect(
      parseMessage({
        sender: 'Carrier',
        contentType: 'text/vnd.wap.connectivity-xml',
        content: SAMPLE_CP_XML,
        authInfo: { sec: 'NETWPIN', checked: true, pass: false },
      }),
    ).toBeNull();

    const apns = parseProvisioningDoc(SAMPLE_CP_XML);
    expect(apns).toHaveLength(2);
    expect(apns[0]).toMatchObject({
      carrier: 'Anser Mobile Internet',
      apn: 'internet.anser.example',
      authtype: '2',
      user: 'anser',
      types: ['default'],
    });
    expect(apns[1]).toMatchObject({
      carrier: 'Anser MMS',
      apn: 'mms.anser.example',
      mmsc: 'http://mmsc.anser.example',
      mmsproxy: '10.12.0.10',
      mmsport: '8080',
      types: ['mms'],
    });
  });

  it('verifies RFC 2202 HMAC-SHA1 vectors and USERPIN signatures', () => {
    expect(hmacSha1Hex('Jefe', new TextEncoder().encode('what do ya want for nothing?'))).toBe('EFFCDF6AE5EB2FA2D27416D5F184DF9C259A7C79');
    const cp = sampleCpMessage('4321');
    expect(isDocumentValid('4321', cp.authInfo!)).toBe(true);
    expect(isDocumentValid('0000', cp.authInfo!)).toBe(false);
    expect(() => isDocumentValid('1234', { sec: 'USERNETWPIN' })).toThrow(/not supported/);
  });

  it('orders SI updates, discards older duplicates, and sweeps viewed SI messages on restart', async () => {
    const first = parseMessage(
      {
        sender: '+100',
        contentType: 'text/vnd.wap.si',
        content: '<si><indication si-id="a" created="2026-12-28T10:00:00Z">First</indication></si>',
      },
      5000,
    )!;
    const older = parseMessage(
      {
        sender: '+100',
        contentType: 'text/vnd.wap.si',
        content: '<si><indication si-id="a" created="2026-12-28T09:00:00Z">Older</indication></si>',
      },
      6000,
    )!;
    const newer = parseMessage(
      {
        sender: '+100',
        contentType: 'text/vnd.wap.si',
        content: '<si><indication si-id="a" created="2026-12-28T11:00:00Z">Newer</indication></si>',
      },
      7000,
    )!;

    expect((await putMessage(first)).status).toBe('new');
    expect((await putMessage(older)).status).toBe('discard');
    const updated = await putMessage(newer);
    expect([updated.status, (updated as { message: { timestamp: string; text: string } }).message]).toEqual([
      'update',
      expect.objectContaining({ timestamp: '5000', text: 'Newer' }),
    ]);

    const loaded = await retrieveMessage('5000');
    expect(loaded.text).toBe('Newer');

    await resetDbConnection();
    await expect(retrieveMessage('5000')).rejects.toThrow(/not found/);
  });
});

describe('a new start for each message', () => {
  const indication = (words: string, created: string, more = '') =>
    parseMessage(
      { sender: '+100', contentType: 'text/vnd.wap.si', content: `<si><indication si-id="b" created="${created}"${more}>${words}</indication></si>` },
      Date.parse(created),
    )!;

  it('knows the messages of the start before, and has written its own when it is done', async () => {
    const first = indication('First', '2026-12-28T10:00:00Z');
    expect((await putMessage(first)).status).toBe('new');

    await resetDbConnection();
    expect((await putMessage(indication('Older', '2026-12-28T09:00:00Z'))).status).toBe('discard');

    await resetDbConnection();
    expect((await putMessage(indication('Newer', '2026-12-28T11:00:00Z'))).status).toBe('update');

    await resetDbConnection();
    const gone = await putMessage(indication('', '2026-12-28T12:00:00Z', ' action="delete"'));
    expect(gone.deleted.map((message) => message.text)).toEqual(['Newer']);

    await resetDbConnection();
    await expect(retrieveMessage(first.timestamp)).rejects.toThrow(/not found/);
  });
});

describe('SI and SL messages in the app', () => {
  it('opens with no diagnostics, posts a notice for medium priority, opens on tap, and launches links', async () => {
    phone.answerActivity = () => null;
    const { runtime } = await wappush();
    expect(runtime.diagnostics).toEqual([]);

    await act(async () =>
      phone.send(
        'wappush-received',
        sampleSiMessage({
          content: '<si><indication href="https://anser.example/pay" si-id="bill-1" action="signal-medium">Pay bill</indication></si>',
        }),
      ),
    );
    await settle(30);
    expect(notices).toHaveLength(1);
    expect([notices[0]!.title, notices[0]!.options.body]).toEqual(['+15550199', 'Pay bill https://anser.example/pay']);

    await act(async () => notices[0]!.click());
    await settle(30);
    expect(notices[0]!.closed).toBe(true);
    expect(text('.wappush-text')).toBe('Pay bill');

    await tap('https://anser.example/pay');
    expect(phone.activities).toEqual([{ name: 'view', data: { type: 'url', url: 'https://anser.example/pay' } }]);
  });

  it('respects wap.push.enabled, sender allowlist, updates in place, and closes on delete', async () => {
    await wappush();
    phone.setSetting('wap.push.enabled', false);
    await act(async () => phone.send('wappush-received', sampleSiMessage()));
    await settle(20);
    expect(notices).toHaveLength(0);

    phone.setSetting('wap.push.enabled', true);
    setWhiteList(['+1999']);
    await act(async () => phone.send('wappush-received', sampleSiMessage({ sender: '+1222' })));
    await settle(20);
    expect(text('.wappush-text')).toBe('');

    setWhiteList([]);
    await act(async () =>
      phone.send(
        'wappush-received',
        sampleSiMessage({
          content:
            '<si><indication href="https://anser.example/live" si-id="live-1" created="2026-12-28T10:00:00Z" action="signal-high">Version 1</indication></si>',
        }),
      ),
    );
    await settle(30);
    expect(text('.wappush-text')).toBe('Version 1');

    await act(async () =>
      phone.send(
        'wappush-received',
        sampleSiMessage({
          content:
            '<si><indication href="https://anser.example/live" si-id="live-1" created="2026-12-28T11:00:00Z" action="signal-medium">Version 2</indication></si>',
        }),
      ),
    );
    await settle(30);
    expect(text('.wappush-text')).toBe('Version 2');

    await act(async () =>
      phone.send(
        'wappush-received',
        sampleSiMessage({
          content: '<si><indication si-id="live-1" created="2026-12-28T12:00:00Z" action="delete"></indication></si>',
        }),
      ),
    );
    await settle(100);
    expect(closed).toHaveBeenCalled();
  });
});

describe('OMA Client Provisioning', () => {
  it('walks through multi-APN details, checks USERPIN, and saves APNs into settings', async () => {
    await wappush();
    await act(async () => phone.send('wappush-received', sampleCpMessage('2580')));
    await settle(30);
    expect(notices).toHaveLength(1);

    await act(async () => phone.send('notification', { clicked: true, tag: notices[0]!.options.tag }));
    await settle(30);
    expect(screen.getByText(/Your carrier is sharing configuration information/)).toBeTruthy();

    await tap('Accept');
    await settle(200);
    expect(screen.getByText('Anser Mobile Internet')).toBeTruthy();
    expect(screen.getByText('Anser MMS')).toBeTruthy();

    // Inspect one APN's details on the stack, then return
    fireEvent.click(screen.getByText('Anser MMS'));
    await settle(45);
    expect(screen.getByText('http://mmsc.anser.example')).toBeTruthy();
    await tap('Back');
    await settle(45);

    await tap('Next');
    await settle(45);
    const done = () => screen.getByRole('button', { name: 'Done' });
    expect(done().hasAttribute('disabled')).toBe(true);

    // Wrong PIN shows error banner and does not save
    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '9999' } });
    await tap('Done');
    await settle(20);
    expect(screen.getByText('PIN is not correct.')).toBeTruthy();
    expect(phone.settings['ril.data.cp.apns']).toBeUndefined();

    // Correct PIN provisions APNs and finishes
    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '2580' } });
    await tap('Done');
    await settle(30);
    expect(screen.getByText('APN(s) saved.')).toBeTruthy();
    const savedCp = phone.settings['ril.data.cp.apns'] as Record<string, Record<string, Array<{ apn: string }>>>;
    expect(savedCp['310']!['260']!.map((a) => a.apn)).toEqual(['internet.anser.example', 'mms.anser.example']);
    const slots = phone.settings['ril.data.apnSettings'] as Array<Array<{ apn: string; types: string[] }>>;
    expect(slots[0]!.map((a) => [a.types[0], a.apn])).toEqual([
      ['default', 'internet.anser.example'],
      ['mms', 'mms.anser.example'],
    ]);

    await tap('Finish');
    await settle(100);
    expect(closed).toHaveBeenCalled();
  });

  it('asks before quitting an unprocessed configuration message, and deletes it on Quit', async () => {
    await wappush();
    const cp = sampleCpMessage('1234');
    await act(async () => phone.send('wappush-received', cp));
    await settle(30);
    const tag = notices[0]!.options.tag!;
    await act(async () => phone.send('notification', { clicked: true, tag }));
    await settle(20);
    await tap('Accept');
    await settle(200);
    await tap('Close');
    await settle(20);
    expect(screen.getByText(/The message has not been processed yet/)).toBeTruthy();
    await tap('Quit');
    await settle(100);
    await expect(retrieveMessage(tag)).rejects.toThrow(/not found/);
    expect(closed).toHaveBeenCalled();
  });
});
