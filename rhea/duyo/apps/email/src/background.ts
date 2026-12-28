import { playSound } from '#kit';
import { kept } from '#kit/db.js';
import { notice, takeNotices } from '#kit/notes.js';

import type { Account, Sending, Synced } from './engine.js';
import { account, allAccounts, api, letSleep, shown } from './mail.js';
import { many, NO_SUBJECT, sendingText } from './model.js';

/** Mail that comes, and mail that could not go, while nobody looks. When to check is the engine's: it asks the phone to wake it. */

export type Noted = { kind: 'message'; accountId: string; messageId: string } | { kind: 'inbox' | 'outbox' | 'password'; accountId: string };

interface Told {
  count: number;
  from: string[];
}
const toldKey = (accountId: string) => `email.told.${accountId}`;
const ICON = '/rhea/skin/icons/email.svg';
const NAMES = 4;

/** What of `synced` nobody has seen is told of: one notice for each account, which counts on until the inbox is looked at. */
async function tellOf(synced: Synced, watched: (accountId: string, count: number) => boolean, open: (what: Noted) => void): Promise<void> {
  const several = allAccounts().length > 1;
  for (const { id, address, count, latestMessageInfos: latest } of synced.updates ?? []) {
    if (watched(id, count) || !count || !account(id)?.notifyOnNew) continue;
    const before = await kept.get<Told>(toldKey(id), { count: 0, from: [] });
    const newest = [...latest].sort((a, b) => b.date - a.date);
    const all: Told = { count: before.count + count, from: [...new Set([...newest.map(({ from }) => from), ...before.from])].slice(0, NAMES) };
    await kept.set(toldKey(id), all);
    const one = all.count === 1 ? newest[0] : undefined;
    const data: Noted = one ? { kind: 'message', accountId: id, messageId: one.messageSuid } : { kind: 'inbox', accountId: id };
    const title = one && !several ? one.subject || NO_SUBJECT : `${many(all.count, 'new mail')}${several ? ` (${address})` : ''}`;
    const body = one ? (several ? `${one.from}: ${one.subject || NO_SUBJECT}` : one.from) : all.from.join(', ');
    // The first makes a sound; that there are more now, only the notice says.
    const options = { body, tag: `inbox ${id}`, data, icon: ICON, silent: before.count > 0 };
    notice(title, options, () => open(data));
  }
}

/** The server lets the phone in no more, and nobody looks. */
export function tellShutOut({ id, name }: Account, open: (what: Noted) => void): void {
  const data: Noted = { kind: 'password', accountId: id };
  notice('Mail password refused', { body: name, tag: `password ${id}`, data, icon: ICON }, () => open(data));
}

/** The inbox of this account is in sight. */
export async function seen(accountId: string): Promise<void> {
  takeNotices<Noted | undefined>((data) => data?.accountId === accountId && data.kind !== 'outbox' && data.kind !== 'password');
  await kept.set(toldKey(accountId), { count: 0, from: [] });
}

interface Ears {
  /** New mail for the account on the screen. Answers whether somebody sees it. */
  came(accountId: string, count: number): boolean;
  open(what: Noted): void;
  say(words: string): void;
  sending(status: Sending): void;
}

export function listen({ came, open, say, sending }: Ears): void {
  api.oncronsyncstop = (synced) => {
    void tellOf(synced, (id, count) => !document.hidden && shown()?.id === id && came(id, count), open)
      .catch((error: unknown) => console.warn(`No notice of new mail: ${String(error)}`))
      .finally(() => letSleep(synced.accountIds));
  };
  api.onbackgroundsendstatus = (status) => {
    sending(status);
    const words = sendingText(status);
    if (!words) return;
    if (status.state === 'success' && account(status.accountId)?.playSoundOnSend) playSound('/sounds/firefox_sent.opus', 'notification');
    if (!document.hidden) say(words);
    else if (status.state === 'error' && status.emitNotifications) {
      const data: Noted = { kind: 'outbox', accountId: status.accountId };
      notice('Mail not sent', { body: words, tag: 'outbox', data, icon: ICON }, () => open(data));
    }
  };
}
