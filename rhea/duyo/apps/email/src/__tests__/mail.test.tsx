import { kept } from '#kit/db.js';
import { pretendActivity, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open, settle, tap, text, texts } from '#kit/test/open.js';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { forgetMail } from '../mail.js';
import { mailPack } from '../parts.js';
import { fillMail, person, pretendEngine, type PretendEngine } from '../pretend.js';
import '../views/App.js';
import { fileName } from '../views/Compose.js';

let phone: PretendPhone;
let engine: PretendEngine;
let notices: Array<{ title: string; body?: string; tag?: string; silent?: boolean; tap(): void; gone: boolean }>;

beforeEach(async () => {
  await kept.set('email.told.0', null);
  phone = pretendPhone();
  engine = pretendEngine();
  forgetMail();
  notices = [];
  class Notice extends EventTarget {
    gone = false;
    constructor(title: string, options: NotificationOptions) {
      super();
      notices.push(Object.assign(this, { title }, options, { tap: () => this.dispatchEvent(new Event('click')) }) as never);
    }
    close() {
      this.gone = true;
    }
  }
  vi.stubGlobal('Notification', Notice);
  hide(false);
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  phone.contacts.set('1', { id: '1', name: ['Ada King'], givenName: ['Ada'], familyName: ['King'], email: [{ type: ['home'], value: 'king@example.org' }] });
});

// These tests wait by the clock (`settle(60)`), not for the list itself. While the computer is busy, with other
// checks or a build beside them, 60 ms can be too short. Then one of them fails, a different one each time, often the
// first with "Cannot read properties of undefined (reading 'getAttribute')". Seen several times in December 2026, and
// each time it passed alone: `npx vitest run apps/email`. If it passes there, E-Mail is fine.
const start = async () => {
  open({ kind: 'Mail.App' }, mailPack);
  await settle(60);
};
const lines = () => [...document.querySelectorAll('.mail-line')].filter(shownOnly);
const title = () => [...document.querySelectorAll('.rhea-header h1')].at(-1)?.textContent;
const type = (label: string, value: string) => act(async () => void fireEvent.change([...screen.getAllByLabelText(label)].at(-1)!, { target: { value } }));
const openLine = async (name: RegExp) => {
  await act(async () => void fireEvent.click(lines().find((line) => name.test(line.getAttribute('aria-label') ?? ''))!));
  await settle(60);
};
const shownOnly = (element: Element) => {
  for (let one: Element | null = element; one; one = one.parentElement) if (getComputedStyle(one).display === 'none' || (one as HTMLElement).hidden) return false;
  return true;
};
const alert = () => [...document.querySelectorAll('[role=alert]')].filter(shownOnly).at(-1)?.textContent ?? null;
const hide = (hidden: boolean) => {
  Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
  Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true });
};
const toast = () => text('.rhea-toast');
const choose = (name: string) => act(async () => void fireEvent.click([...screen.getAllByText(name)].at(-1)!));

describe('the list', () => {
  test('shows the inbox of the default account, the newest first', async () => {
    fillMail(engine);
    await start();
    expect(text('h1')).toBe('Inbox (7)');
    expect(lines()[0]!.getAttribute('aria-label')).toMatch(/^Unread, Mary Somerville, Tea on Friday\?/);
    expect(lines()[2]!.getAttribute('aria-label')).not.toMatch(/Unread/);
    expect(text('.mail-said')).toMatch(/^Last checked: /);
    // Only what is in sight is drawn.
    expect(lines().length).toBeLessThan(43);
  });

  test('another folder, and another account', async () => {
    fillMail(engine);
    engine.addAccount('office@example.org');
    await start();
    await tap('Folders');
    await tap('Sent');
    await settle(60);
    expect(text('h1')).toBe('Sent');
    // Whom it went to, not who wrote it.
    expect(lines()[0]!.textContent).toContain('Charles Babbage');
    await tap('Folders');
    await tap('office@example.org');
    await settle(60);
    expect(text('h1')).toBe('Inbox');
    expect(text('.rhea-empty')).toContain('No mail in this folder');
  });

  test('several: star, read, move, delete', async () => {
    fillMail(engine);
    await start();
    await tap('Select messages');
    expect(text('h1')).toBe('None selected');
    await openLine(/Tea on Friday/);
    await openLine(/The plans/);
    expect(text('h1')).toBe('2 selected');
    // One of them has a star already; then both get one.
    await tap('Add star');
    await settle(30);
    expect(engine.asked).toContain('star Tea on Friday?, The plans for the engine');
    expect(toast()).toBe('2 mails starred');
    expect(text('h1')).toBe('Inbox (7)');

    await act(async () => void fireEvent.contextMenu(lines()[0]!));
    expect(text('h1')).toBe('1 selected');
    await tap('Move');
    await settle(30);
    const [picker] = [...document.querySelectorAll('.rhea-panel[data-open]')].slice(-1);
    // Not where it is, and not where nothing can be put.
    expect(within(picker as HTMLElement).queryByRole('button', { name: /Outbox/ })).toBeNull();
    await act(async () => void fireEvent.click(within(picker as HTMLElement).getByRole('button', { name: 'Projects' })));
    await settle(30);
    expect(toast()).toBe('1 mail moved');
    expect(text('h1')).toBe('Inbox (6)');

    await act(async () => void fireEvent.contextMenu(lines()[0]!));
    await tap('Delete');
    expect(screen.getByText('Delete this mail?')).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!));
    await settle(30);
    expect(engine.asked).toContain('delete The plans for the engine');
    expect(lines()[0]!.textContent).toContain('The weekly paper');
  });

  test('says when the phone is offline, and asks the server otherwise', async () => {
    fillMail(engine);
    await start();
    await tap('Check for mail');
    expect(engine.asked).toContain('refresh');
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    await tap('Check for mail');
    expect(toast()).toBe('The phone is offline.');
  });

  test('looks for words, everywhere or in one place', async () => {
    fillMail(engine);
    await start();
    await tap('Search');
    await settle(320);
    await type('Search mail', 'plans');
    await settle(320);
    const found = () => lines().filter((line) => line.closest('.rhea-panel'));
    expect(found()).toHaveLength(1);
    expect(texts('mark')).toContain('plans');
    await act(async () => void fireEvent.click(screen.getByRole('tab', { name: 'From' })));
    await settle(60);
    expect(found()).toHaveLength(0);
    expect(document.body.textContent).toContain('Nothing found');
  });
});

describe('one mail', () => {
  test('is read, and what it says is told apart', async () => {
    fillMail(engine);
    await start();
    await openLine(/The plans/);
    expect(engine.asked).toContain('read The plans for the engine');
    expect(texts('.mail-person')).toEqual(['Charles Babbage', 'ada@mail.test', 'Mary Somerville', 'Luigi Menabrea']);
    expect([...document.querySelectorAll('.mail-plain p')].map((part) => part.getAttribute('data-kind'))).toEqual(['text', 'quote', 'quote', 'signature']);
    await act(async () => void fireEvent.click(document.querySelector('.mail-plain a')!));
    expect(document.body.textContent).toContain('Open this page?');
    await tap('Open');
    expect(phone.activities.at(-1)).toMatchObject({ name: 'view', data: { type: 'url', url: 'https://example.org/engine' } });
  });

  test('goes on to the next one, and closes when it is deleted', async () => {
    fillMail(engine);
    await start();
    await openLine(/Tea on Friday/);
    expect(screen.getByRole('button', { name: 'Newer mail' })).toHaveProperty('disabled', true);
    await tap('Older mail');
    await settle(30);
    expect(text('.mail-top h2')).toBe('The plans for the engine');
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!));
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!));
    await settle(340);
    expect(toast()).toBe('Mail deleted');
    expect(document.querySelector('.mail-top')).toBeNull();
  });

  test('loads an attachment, then opens it', async () => {
    fillMail(engine);
    await start();
    await openLine(/The plans/);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /wheels\.csv/ })));
    await settle(30);
    expect(phone.activities.at(-1)).toMatchObject({ name: 'open', data: { type: 'text/csv', filename: 'wheels.csv' } });
  });

  test('from the web shows no pictures unasked', async () => {
    fillMail(engine);
    await start();
    await openLine(/The weekly paper/);
    const frame = () => document.querySelector<HTMLIFrameElement>('.mail-page iframe')!;
    expect(frame().getAttribute('sandbox')).toBe('allow-same-origin');
    expect(frame().contentDocument!.documentElement.innerHTML).toContain("img-src blob: data:\"");
    expect(engine.asked).not.toContain('pictures');
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /Show pictures/ })));
    expect(engine.asked).toContain('pictures');
    expect(frame().contentDocument!.documentElement.innerHTML).toContain('img-src blob: data: http: https:');
    expect(screen.queryByRole('button', { name: /Show pictures/ })).toBeNull();
  });
});

describe('writing', () => {
  test('a new mail, to somebody from the contacts and to an address', async () => {
    fillMail(engine);
    await start();
    await tap('New mail');
    await settle(60);
    expect(screen.getByRole('button', { name: 'Send' })).toHaveProperty('disabled', true);
    await type('To', 'kin');
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /Ada King/ })));
    await type('To', 'alan@example.org');
    await type('Subject', 'Hello');
    await type('Message', 'How are you?');
    await tap('Send');
    await settle(360);
    expect(engine.sent[0]).toMatchObject({ to: [{ name: 'Ada King', address: 'king@example.org' }, { address: 'alan@example.org' }], subject: 'Hello', body: { text: 'How are you?' } });
    expect(toast()).toBe('Mail sent');
    expect(title()).not.toBe('New mail');
  });

  test('an address that cannot be one is not sent to', async () => {
    fillMail(engine);
    await start();
    await tap('New mail');
    await settle(60);
    await type('To', 'alan');
    await tap('Send');
    expect(document.body.textContent).toContain('“alan” is no mail address.');
    expect(document.querySelector('.rhea-chip[data-wrong]')).toBeTruthy();
    expect(engine.sent).toHaveLength(0);
  });

  test('an answer to all leaves out oneself, and a forwarded one says what is missing', async () => {
    fillMail(engine);
    await start();
    await openLine(/The plans/);
    await tap('Reply or forward');
    await choose('Reply to all');
    await settle(60);
    expect(texts('.rhea-chip')).toEqual(['Charles Babbage', 'Mary Somerville', 'Luigi Menabrea']);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toContain('Charles Babbage wrote:');
    // Nothing was written: nothing to keep.
    await tap('Close');
    await settle(360);
    expect(engine.asked.some((what) => what.startsWith('save'))).toBe(false);
    await tap('Reply or forward');
    await choose('Forward');
    await settle(60);
    expect(toast()).toBe('The attachments of this mail are not forwarded.');
  });

  test('is kept as a draft, and gone on with', async () => {
    fillMail(engine);
    await start();
    await tap('New mail');
    await settle(60);
    await type('Subject', 'Half');
    await tap('Close');
    await choose('Keep as draft');
    await settle(360);
    expect(engine.asked).toContain('save Half');
    await tap('Folders');
    await tap('Drafts on this phone');
    await settle(60);
    await openLine(/Half/);
    expect((screen.getByPlaceholderText('Subject') as HTMLInputElement).value).toBe('Half');
    await tap('Close');
    await choose('Delete');
    await settle(360);
    expect(engine.asked).toContain('discard');
    expect(engine.mails.some(({ header }) => header.subject === 'Half')).toBe(false);
  });

  test('is kept when the app is left', async () => {
    fillMail(engine);
    await start();
    await tap('New mail');
    await settle(60);
    await type('Subject', 'Called away');
    hide(true);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(engine.asked).toContain('save Called away');
  });

  test('what was refused waits in the outbox and says why', async () => {
    fillMail(engine);
    await start();
    await tap('New mail');
    await settle(60);
    await type('To', 'nobody@example.org');
    await tap('Send');
    await settle(360);
    expect(toast()).toBe('An address was refused. The mail is in the outbox.');
    await tap('Folders');
    await tap('Outbox');
    await settle(60);
    await openLine(/^Not sent, nobody@example.org/);
    expect(alert()).toContain('Your mail server refused nobody@example.org.');
  });

  test('files: as large as servers take', async () => {
    fillMail(engine);
    await start();
    phone.answerActivity = () => ({ blob: new File(['x'], '/sdcard/DCIM/cat.jpg', { type: 'image/jpeg' }) });
    await tap('New mail');
    await settle(60);
    await tap('Attach a file');
    await settle(30);
    expect(screen.getByRole('button', { name: 'Remove cat.jpg' })).toBeTruthy();
    const large = new Blob(['x'], { type: 'video/mp4' });
    Object.defineProperty(large, 'size', { value: 23 * 1024 * 1024 });
    phone.answerActivity = () => ({ blob: large });
    await tap('Attach a file');
    await settle(30);
    expect(document.body.textContent).toContain('“attachment2.mp4” is too large to send.');
    expect(fileName('', 'image/x-icon; a=b', 3)).toBe('attachment3.icon');
  });

  test('for another app: an address from a page, and its answer', async () => {
    fillMail(engine);
    const asked = pretendActivity('view', { type: 'url', url: 'mailto:alan@example.org?subject=Can%20a%20machine%20think%3F&cc=mary@example.org' });
    phone.send('activity', asked);
    await start();
    await settle(60);
    expect(texts('.rhea-chip')).toEqual(['alan@example.org', 'mary@example.org']);
    expect((screen.getByPlaceholderText('Subject') as HTMLInputElement).value).toBe('Can a machine think?');
    await tap('Send');
    await settle(360);
    expect(asked.answered).toBe(true);
  });

  test('for another app without an account: first the account, then the mail', async () => {
    const asked = pretendActivity('share', { type: 'url', url: 'https://example.org/' });
    phone.send('activity', asked);
    await start();
    expect(title()).toBe('New account');
    await type('Your name', 'Ada');
    await type('Mail address', 'ada@mail.test');
    await type('Password', 'pretend');
    await tap('Next');
    await settle(60);
    await tap('Go to your mail');
    await settle(360);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('https://example.org/');
  });
});

describe('accounts', () => {
  test('one is made with its address and password, after a wrong one', async () => {
    await start();
    expect(title()).toBe('New account');
    await type('Your name', 'Ada');
    await type('Mail address', 'ada@mail.test');
    await type('Password', 'wrong');
    await tap('Next');
    await settle(60);
    expect(alert()).toBe('The user name or the password is wrong.');
    await type('Password', 'pretend');
    await tap('Next');
    await settle(60);
    expect(title()).toBe('All done');
    await tap('Go to your mail');
    await settle(360);
    expect(text('h1')).toBe('Inbox');
    expect(screen.queryByText('New account')).toBeNull();
  });

  test('Google is reached by IMAP with a password for the app, Microsoft not at all', async () => {
    await start();
    await type('Your name', 'Ada');
    await type('Mail address', 'ada@gmail.com');
    await type('Password', 'pretend');
    expect(document.body.textContent).toContain('It wants one made for this one app');
    await tap('Next');
    await settle(60);
    expect(engine.asked.at(-1)).toContain('"hostname":"imap.gmail.com","port":993,"socketType":"SSL"');
    engine.asked.length = 0;
    engine.accounts[0]!.deleteAccount();
    await settle(60);
    forgetMail();
  });

  test('servers of one’s own: the port follows the encryption, and none is asked about', async () => {
    await start();
    await type('Your name', 'Ada');
    await type('Mail address', 'ada@home.example');
    await type('Password', 'pretend');
    await tap('Next');
    await settle(60);
    expect(alert()).toContain('How to reach this address is not known.');
    await tap('Set it up yourself');
    await settle(30);
    expect((screen.getByLabelText('Server') as HTMLInputElement).value).toBe('imap.home.example');
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /^Encryption/ })));
    await choose('None (not safe)');
    await settle(30);
    expect(document.body.textContent).toContain('Not encrypted');
    await tap('Use it anyway');
    expect((screen.getByLabelText('Port') as HTMLInputElement).value).toBe('143');
    await type('SMTP port', '2525');
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Next' }).at(-1)!));
    await settle(60);
    const [, config] = /^create (.*)$/.exec(engine.asked.filter((what) => what.startsWith('create')).at(-1)!)!;
    expect(JSON.parse(config!)).toMatchObject({ type: 'imap+smtp', incoming: { hostname: 'imap.home.example', port: 143, socketType: 'plain', username: 'ada@home.example' }, outgoing: { hostname: 'smtp.home.example', port: 2525, socketType: 'SSL' } });
    expect(title()).toBe('All done');
  });

  test('settings: how often, the signature, and deleting it', async () => {
    fillMail(engine);
    engine.addAccount('office@example.org');
    await start();
    await tap('Folders');
    await tap('Settings');
    await settle(30);
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: /^ada@mail\.test/ }).at(-1)!));
    await settle(30);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /^Check for new mail/ })));
    await choose('Every 15 minutes');
    expect(engine.asked).toContain('account {"syncInterval":900000}');
    await act(async () => void fireEvent.click(screen.getByRole('switch', { name: 'Signature under each mail' })));
    expect(engine.asked).toContain('identity {"signatureEnabled":true}');
    const signature = screen.getByLabelText('Signature');
    await act(async () => {
      fireEvent.focus(signature);
      fireEvent.change(signature, { target: { value: 'Ada' } });
      fireEvent.blur(signature);
    });
    expect(engine.asked).toContain('identity {"signature":"Ada"}');
    await tap('Delete account');
    await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!));
    await settle(360);
    expect(engine.accounts.map(({ name }) => name)).toEqual(['office@example.org']);
  });

  test('a password the server no longer takes is asked for again', async () => {
    fillMail(engine);
    await start();
    await act(async () => void engine.api.onbadlogin!(engine.accounts[0]!, 'bad-user-or-pass', 'outgoing'));
    await settle(30);
    expect(alert()).toContain('sending mail (SMTP)');
    await type('New password', 'new');
    await tap('Save');
    await settle(30);
    expect(engine.asked).toEqual(expect.arrayContaining(['account {"outgoingPassword":"new"}', 'try again']));
  });
});

describe('a password refused while nobody looks', () => {
  test('is told by a notice, and asked for when the app is seen or mail is checked for', async () => {
    fillMail(engine);
    await start();
    hide(true);
    await act(async () => void engine.api.onbadlogin!(engine.accounts[0]!, 'bad-user-or-pass', 'incoming'));
    expect(notices.at(-1)).toMatchObject({ title: 'Mail password refused', body: 'ada@mail.test' });
    expect(title()).not.toBe('Password');
    hide(false);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(title()).toBe('Password');
    await settle(60);
    await tap('Back');
    await settle(360);
    await tap('Check for mail');
    expect(title()).toBe('Password');
    await settle(60);
    await type('New password', 'new');
    await tap('Save');
    await settle(360);
    await tap('Check for mail');
    expect(engine.asked.slice(-2)).toEqual(['try again', 'refresh']);
  });
});

describe('in the background', () => {
  const found = (count: number, more: Array<{ from: string; subject: string; messageSuid: string }>) => [{ id: '0', address: 'ada@mail.test', count, latestMessageInfos: more.map((one, at) => ({ ...one, date: Date.now() - at, accountId: '0' })) }];

  test('new mail is told of, counted on, and taken back when the inbox is seen', async () => {
    fillMail(engine);
    hide(true);
    await start();
    const unlock = vi.fn();
    engine.synced(found(1, [{ from: 'Mary Somerville', subject: 'Tea on Friday?', messageSuid: 'm1' }]), unlock);
    await settle(60);
    expect(notices[0]).toMatchObject({ title: 'Tea on Friday?', body: 'Mary Somerville', silent: false });
    // The phone may sleep again.
    expect(unlock).toHaveBeenCalled();
    engine.synced(found(2, [{ from: 'Alan', subject: 'One', messageSuid: 'm2' }, { from: 'Mary Somerville', subject: 'Two', messageSuid: 'm3' }]));
    await settle(60);
    expect(notices[1]).toMatchObject({ title: '3 new mails', body: 'Alan, Mary Somerville', silent: true, tag: 'inbox 0' });
    hide(false);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await settle(60);
    expect(notices[1]!.gone).toBe(true);
    expect(text('h1')).toMatch(/^Inbox/);
    hide(true);
    engine.synced(found(1, [{ from: 'Alan', subject: 'Three', messageSuid: 'm4' }]));
    await settle(60);
    expect(notices[2]).toMatchObject({ title: 'Three' });
  });

  test('a notice opens its mail', async () => {
    fillMail(engine);
    hide(true);
    await start();
    const id = engine.mails.find(({ header }) => header.subject === 'Tea on Friday?')!.header.id;
    engine.synced(found(1, [{ from: 'Mary Somerville', subject: 'Tea on Friday?', messageSuid: id }]));
    await settle(60);
    hide(false);
    await act(async () => notices[0]!.tap());
    await settle(300);
    expect(text('.mail-top h2')).toBe('Tea on Friday?');
  });

  test('who looks at the inbox is not told by a notice; an account that wants none neither', async () => {
    fillMail(engine);
    await start();
    engine.add('inbox', { author: person('Alan', 'alan@example.org'), subject: 'Just now' }, [engine.plain(1, 'x')]);
    engine.synced(found(1, [{ from: 'Alan', subject: 'Just now', messageSuid: 'm99' }]));
    await settle(60);
    expect(notices).toHaveLength(0);
    expect(lines()[0]!.textContent).toContain('Just now');
    engine.accounts[0]!.notifyOnNew = false;
    hide(true);
    engine.synced(found(1, [{ from: 'Alan', subject: 'More', messageSuid: 'm98' }]));
    await settle(60);
    expect(notices).toHaveLength(0);
  });
});
