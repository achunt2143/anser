import { kept } from '#kit/db.js';
import { pretendActivity, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open, settle, tap, text, texts } from '#kit/test/open.js';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { allDrafts } from '../drafts.js';
import { toPack } from '#kit/to.js';
import { talkPack } from '../talk.js';
import '../views/App.js';

let phone: PretendPhone;
const notes: Array<{ title: string; options: NotificationOptions; click(): void; closed: boolean }> = [];

beforeEach(async () => {
  phone = pretendPhone();
  notes.length = 0;
  vi.stubGlobal(
    'Notification',
    class extends EventTarget {
      constructor(title: string, options: NotificationOptions) {
        super();
        this.#note = { title, options, closed: false, click: () => this.dispatchEvent(new Event('click')) };
        notes.push(this.#note);
      }
      #note: (typeof notes)[number];
      close() {
        this.#note.closed = true;
      }
    },
  );
  await kept.set('draft index', []);
  phone.contacts.set('1', { id: '1', givenName: ['Ada'], familyName: ['Lovelace'], name: ['Ada Lovelace'], tel: [{ type: ['mobile'], value: '+1 555 0101' }] });
  phone.receive('+15550101', 'Are you there?', { timestamp: Date.now() - 60_000, read: true });
  phone.receive('Bank', 'Your code is 991823', { timestamp: Date.now() - 120_000 });
  // Those came before the app was there.
  navigator.mozSetMessageHandler!('sms-received', () => {});
  await settle();
  navigator.mozSetMessageHandler!('sms-received', null);
});
declare global {
  interface Navigator {
    mozSetMessageHandler?(name: string, handler: ((message: unknown) => void) | null): void;
  }
}

const start = async () => {
  open({ kind: 'Messages.App' }, talkPack, toPack);
  await settle(120);
};
const rows = () => texts('.thread .rhea-item-title');
const row = (name: string) => act(async () => void fireEvent.click(screen.getAllByText(name)[0]!));
const write = (value: string) => act(async () => void fireEvent.change(screen.getByLabelText('Message'), { target: { value } }));
const said = () => texts('.talk-message p');
const top = () => text('.rhea-panel[data-open] .rhea-header-title');

describe('Messages', () => {
  test('lists conversations with names, the unread one marked', async () => {
    await start();
    expect(rows()).toEqual(['Ada Lovelace', 'Bank']);
    expect(texts('[data-unread] .rhea-item-title')).toEqual(['Bank']);
    expect(document.querySelector('.rhea-subheader')!.textContent).toBe('Today');
  });

  test('opens one, which reads it; a name cannot be answered', async () => {
    await start();
    await row('Bank');
    await settle(80);
    expect(said()).toEqual(['Your code is 991823']);
    expect(phone.messages.every(({ read }) => read)).toBe(true);
    expect(screen.getByLabelText('Message').closest('[style*="display: none"]')).not.toBeNull();
  });

  test('sends, and shows how it went', async () => {
    await start();
    await row('Ada Lovelace');
    await settle(80);
    expect(text('.whose')).toBe('Mobile, +15550101');
    await write('Yes, I am');
    await tap('Send');
    await settle(80);
    expect(said()).toEqual(['Are you there?', 'Yes, I am']);
    expect(phone.messages.at(-1)).toMatchObject({ receiver: '+15550101', delivery: 'sent' });
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('');
    phone.answerMessage = () => 'RadioDisabledError';
    await write('Hello?');
    await tap('Send');
    await settle(80);
    expect(document.body.textContent).toContain('Airplane mode activated');
    expect(text('.talk-failed')).toContain('Not sent');
    phone.answerMessage = () => 'sent';
    await tap('OK');
    await settle(300);
    await act(async () => void fireEvent.contextMenu(screen.getAllByText('Hello?').at(-1)!));
    await tap('Resend this message');
    await settle(300);
    await tap('Resend');
    await settle(120);
    expect(said()).toEqual(['Are you there?', 'Yes, I am', 'Hello?']);
    expect(text('.talk-failed')).toBeNull();
  });

  test('is heard to leave, unless Settings says otherwise', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    await start();
    await row('Ada Lovelace');
    await settle(80);
    await write('One');
    await tap('Send');
    await settle(80);
    expect(play).toHaveBeenCalledTimes(1);
    act(() => phone.setSetting('message.sent-sound.enabled', false));
    await write('Two');
    await tap('Send');
    await settle(80);
    expect(play).toHaveBeenCalledTimes(1);
    play.mockRestore();
  });

  test('keeps what was not sent as a draft', async () => {
    await start();
    await row('Ada Lovelace');
    await settle(80);
    await write('Half a thou');
    await tap('Back');
    await settle(450);
    expect(await allDrafts()).toMatchObject([{ threadId: 1, content: ['Half a thou'] }]);
    expect(text('.thread .rhea-item-detail')).toBe('Draft: Half a thou');
    await row('Ada Lovelace');
    await settle(80);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Half a thou');
    await write('');
    await tap('Back');
    await settle(450);
    expect(await allDrafts()).toEqual([]);
  });

  test('shows a message that comes while it is open, without a notification', async () => {
    await start();
    await row('Ada Lovelace');
    await settle(80);
    await act(async () => void phone.receive('+15550101', 'Good'));
    await settle(20);
    expect(said()).toEqual(['Are you there?', 'Good']);
    expect(notes).toEqual([]);
    await act(async () => void phone.receive('+15550188', 'Bakery?'));
    await settle(120);
    expect(notes).toMatchObject([{ title: '+15550188', options: { body: 'Bakery?', tag: 'threadId:3', data: { number: '+15550188', threadId: 3 } } }]);
    await act(async () => notes[0]!.click());
    await settle(400);
    expect(top()).toBe('+15550188');
    expect(notes[0]!.closed).toBe(true);
  });

  test('starts one with somebody found by name', async () => {
    phone.contacts.set('2', { id: '2', givenName: ['Grace'], familyName: ['Hopper'], name: ['Grace Hopper'], tel: [{ type: ['work'], value: '+1 555 0103' }] });
    await start();
    await tap('New message');
    await settle(60);
    await act(async () => void fireEvent.change(screen.getByLabelText('To'), { target: { value: 'hop' } }));
    await row('Grace Hopper');
    await write('Hi');
    await tap('Send');
    await settle(450);
    expect(phone.messages.at(-1)).toMatchObject({ receiver: '+1 555 0103', body: 'Hi' });
    expect(top()).toBe('Grace Hopper');
    expect(said()).toEqual(['Hi']);
    expect(document.querySelectorAll('.rhea-panel')).toHaveLength(1);
    expect(await allDrafts()).toEqual([]);
  });

  test('sends to several people, each on their own', async () => {
    await start();
    await tap('New message');
    await settle(60);
    for (const value of ['555 0111', '555 0112']) {
      await act(async () => void fireEvent.change(screen.getByLabelText('To'), { target: { value } }));
      await act(async () => void fireEvent.keyDown(screen.getByLabelText('To'), { key: 'Enter' }));
    }
    await write('Party');
    await tap('Send');
    await settle(450);
    expect(phone.messages.slice(2).map(({ receiver }) => receiver)).toEqual(['555 0111', '555 0112']);
    expect(rows()).toHaveLength(4);
  });

  test('deletes messages and whole conversations', async () => {
    phone.receive('+15550101', 'Second', { read: true });
    navigator.mozSetMessageHandler!('sms-received', () => {});
    await settle();
    await start();
    await row('Ada Lovelace');
    await settle(80);
    await act(async () => void fireEvent.contextMenu(screen.getAllByText('Are you there?').at(-1)!));
    await tap('Delete');
    await settle(300);
    await act(async () => void fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete messages' })).getByRole('button', { name: 'Delete' })));
    await settle(80);
    expect(said()).toEqual(['Second']);
    await tap('Back');
    await settle(450);
    await tap('Actions');
    await tap('Select');
    await settle(300);
    await tap('Select all');
    await tap('Delete');
    await settle(60);
    await act(async () => void fireEvent.click(within(screen.getByRole('dialog', { name: 'Delete messages' })).getByRole('button', { name: 'Delete' })));
    await settle(120);
    expect(phone.messages).toEqual([]);
    expect(document.body.textContent).toContain('No messages');
  });
});

describe('Messages for other apps', () => {
  const asked = async (name: string, data: Record<string, unknown>) => {
    const activity = pretendActivity(name, data);
    phone.send('activity', activity);
    await start();
    await settle(60);
    return activity;
  };

  test('opens the conversation with a number', async () => {
    const activity = await asked('new', { type: 'websms/sms', number: '555 0101' });
    expect(top()).toBe('Ada Lovelace');
    await tap('Back');
    await settle(20);
    expect(activity.answered).toBeInstanceOf(Error);
  });

  test('begins a message with a text, and answers when it is on its way', async () => {
    const activity = await asked('new', { type: 'websms/sms', number: '555 0177', body: 'On my way' });
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('On my way');
    await tap('Send');
    await settle(80);
    expect(activity.answered).toBe(true);
    expect(phone.messages.at(-1)).toMatchObject({ receiver: '555 0177', body: 'On my way' });
  });

  test('shares an address and a contact as text', async () => {
    const card = 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Turing;Alan;;;\r\nTEL:+15550102\r\nEND:VCARD';
    await asked('share', { type: 'text/vcard', blobs: [new Blob([card])] });
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('Alan Turing\n+15550102');
  });
});
