import { dayText, timeText } from '#kit';

import type { Account, Config, Folder, Header, MailApi, Peep, SendStatus } from './engine.js';

/** Texts and rules that need no engine. */

export const NO_SUBJECT = '(no subject)';
export const nameOf = (peep: Peep): string => peep.name || peep.address || 'Unknown';
export const subjectOf = (header: Pick<Header, 'subject'>): string => header.subject?.trim() || NO_SUBJECT;

/** Where the other side of a message is whom it went to, not who wrote it. */
export const isOurs = (folder: Folder | null): boolean => !!folder && ['sent', 'drafts', 'localdrafts', 'outbox'].includes(folder.type);
export const isFresh = (header: Header, folder: Folder | null): boolean => !header.isRead && !isOurs(folder);
export const whoIn = (header: Header, folder: Folder | null): string =>
  isOurs(folder) ? [...(header.to ?? []), ...(header.cc ?? []), ...(header.bcc ?? [])].map(nameOf).join(', ') || 'Nobody yet' : nameOf(header.author);

/** As short as a list needs it: the time of today, the day of what is older. */
export function whenIn(date: Date, now = new Date()): string {
  if (date.toDateString() === now.toDateString()) return timeText(date);
  return date.toLocaleDateString(undefined, date.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' });
}
export const whenLong = (date: Date): string => `${date.toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}, ${timeText(date)}`;
export const lastLooked = (date: Date | null): string => (date ? `Last checked: ${date.toDateString() === new Date().toDateString() ? timeText(date) : `${dayText(date)}, ${timeText(date)}`}` : 'Not checked yet');

export const many = (count: number, one: string, more = `${one}s`): string => `${count} ${count === 1 ? one : more}`;

/** An address somebody could have. Whether they have it, only their server knows. */
export const isAddress = (text: string): boolean => /^[^\s@<>,;"]+@[^\s@<>,;"]+$/.test(text.trim());

/** What was typed, as one or more people: `Ada <ada@example.org>, alan@example.org`. */
export function peepsIn(text: string, parse: MailApi['parseMailbox']): Peep[] {
  // A comma within quotation marks belongs to the name.
  const parts = text.match(/(?:"[^"]*"|[^,;\n])+/g) ?? [];
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const found = parse(part);
      return found?.address ? { name: found.name || '', address: found.address } : { name: '', address: part };
    });
}

/** `mailto:ada@example.org?subject=Tea&cc=…` as what a new mail begins with. */
export function readMailto(url: string): { to: string; cc: string; bcc: string; subject: string; body: string } {
  const [, address = '', query = ''] = /^mailto:([^?]*)\??(.*)$/is.exec(url) ?? [];
  const out = { to: decode(address), cc: '', bcc: '', subject: '', body: '' };
  for (const part of query.split('&')) {
    const [name = '', value = ''] = part.split(/=(.*)/s);
    const key = name.toLowerCase();
    if (key === 'to' && value) out.to = [out.to, decode(value)].filter(Boolean).join(', ');
    else if (key === 'cc' || key === 'bcc' || key === 'subject' || key === 'body') out[key] = decode(value);
  }
  return out;
}
// Not every page writes them as it should; a lone % stays one.
const decode = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

// ---- Accounts --------------------------------------------------------------------------------------------------------

export const KINDS: Record<Account['type'], string> = { 'imap+smtp': 'IMAP and SMTP', 'pop3+smtp': 'POP3 and SMTP', activesync: 'ActiveSync' };

/** Why an account could not be set up, or read. */
export function troubleText(error: string, server = 'the server'): string {
  const where = server === 'the server' ? server : `“${server}”`;
  switch (error) {
    case 'offline':
      return 'The phone is offline. Connect to a network and try again.';
    case 'bad-user-or-pass':
      return 'The user name or the password is wrong.';
    case 'bad-address':
      return 'The server does not know this address. Look for a typing mistake.';
    case 'not-authorized':
      return 'The server says that this account may not be used here.';
    case 'pop-server-not-great':
      return 'This POP3 server lacks what is needed to see which messages are new.';
    case 'needs-app-pass':
    case 'needs-oauth-reauth':
      return 'This server wants a password made for this one app. It is made on the account’s security page.';
    case 'imap-disabled':
    case 'pop3-disabled':
      return `${error === 'imap-disabled' ? 'IMAP' : 'POP3'} is off for this account. It can be turned on in its settings on the web.`;
    case 'bad-security':
      return `There is no safe connection with ${where}. The network or the server may have a problem.`;
    case 'unresponsive-server':
      return `There is no connection with ${where}. The network may have a problem.`;
    case 'server-problem':
      return `There is a problem with ${where}. Try again later.`;
    case 'server-maintenance':
      return `${where} is being repaired. Try again later.`;
    case 'no-config-info':
      return 'How to reach this address is not known. Look for a typing mistake, or set it up yourself.';
    case 'microsoft':
      return 'Outlook and Hotmail let in only programs that Microsoft has registered. Anser is not one of them.';
    case 'user-account-exists':
      return 'This account is there already.';
    default:
      return 'Something went wrong. Look at the network, or set the account up yourself.';
  }
}

/**
 * These two let programs in only with a sign-in on their own page, which works for programs registered with them. Anser is not. Google
 * also takes a password made for one app; Microsoft does not any more.
 */
export const isGoogle = (address: string): boolean => /@(gmail|googlemail)\.com$/i.test(address.trim());
export const isMicrosoft = (address: string): boolean => /@(outlook|hotmail|live|msn)\.(com|[a-z]{2}|com?\.[a-z]{2})$/i.test(address.trim());

export const googleConfig = (address: string): Config => ({
  type: 'imap+smtp',
  incoming: { hostname: 'imap.gmail.com', port: 993, socketType: 'SSL', username: address, authentication: 'password-cleartext' },
  outgoing: { hostname: 'smtp.gmail.com', port: 465, socketType: 'SSL', username: address, authentication: 'password-cleartext' },
});

/** The usual port for each way to connect. */
export const PORTS = {
  imap: { SSL: 993, STARTTLS: 143, plain: 143 },
  pop3: { SSL: 995, STARTTLS: 110, plain: 110 },
  smtp: { SSL: 465, STARTTLS: 587, plain: 587 },
} as const;

export const EVERY = [
  { value: 0, label: 'Manually' },
  { value: 5 * 60_000, label: 'Every 5 minutes' },
  { value: 10 * 60_000, label: 'Every 10 minutes' },
  { value: 15 * 60_000, label: 'Every 15 minutes' },
  { value: 30 * 60_000, label: 'Every 30 minutes' },
  { value: 60 * 60_000, label: 'Every hour' },
];
export const RANGES = [
  { value: 'auto', label: 'Automatic' },
  { value: '1d', label: '1 day' },
  { value: '3d', label: '3 days' },
  { value: '1w', label: '1 week' },
  { value: '2w', label: '2 weeks' },
  { value: '1m', label: '1 month' },
  { value: 'all', label: 'All messages' },
];

// ---- Sending ---------------------------------------------------------------------------------------------------------

const badAddress = ({ badAddresses, err }: SendStatus): boolean => !!badAddresses?.length || err === 'bad-recipient' || err === 'bad-address';

/** What there is to say about a mail that is on its way. */
export function sendingText(status: SendStatus): string {
  switch (status.state) {
    case 'pending':
      return 'No network. The mail waits in the outbox.';
    case 'sending':
      return 'Sending…';
    case 'success':
      return 'Mail sent';
    case 'error':
      return badAddress(status) ? 'An address was refused. The mail is in the outbox.' : 'The mail could not be sent. It is in the outbox.';
    default:
      return '';
  }
}
export const whyNotSent = (status: SendStatus): string =>
  badAddress(status)
    ? `Your mail server refused ${status.badAddresses?.length ? status.badAddresses.join(', ') : 'one or more of the addresses'}. Look for typing mistakes.`
    : 'This message could not be sent.';

/** As much as most servers take. */
export const MOST_ATTACHED = 22 * 1024 * 1024;

// ---- Text ------------------------------------------------------------------------------------------------------------

export interface Piece {
  kind: 'text' | 'signature' | 'leadin' | 'quote' | 'small';
  depth: number;
  text: string;
}
/** The engine tells what is quoted, a signature, or a list's footer: kinds and texts in turn. */
export function piecesOf(content: Array<number | string>): Piece[] {
  const out: Piece[] = [];
  for (let at = 0; at < content.length; at += 2) {
    const code = content[at] as number;
    const base = code & 0xf;
    const kind = base === 4 ? 'quote' : base === 3 ? 'leadin' : base === 2 ? 'signature' : base > 4 ? 'small' : 'text';
    out.push({ kind, depth: kind === 'quote' ? ((code >> 8) & 0xff) + 1 : 0, text: content[at + 1] as string });
  }
  return out;
}
