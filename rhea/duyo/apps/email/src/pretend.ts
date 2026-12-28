import { pretendActivity, pretendWhereNeeded, type PretendPhone } from '#kit/pretend.js';

import type { Account, Attachment, Body, BodyRep, Composer, Folder, Header, MailApi, Matched, Peep, SendStatus, Slice, Synced } from './engine.js';

/** Mail for a browser and for the tests: it answers as the engine does, but has no server. */

const MINUTE = 60_000;
const later = (what: () => void, ms = 0): void => void setTimeout(what, ms);
export const person = (name: string, address: string): Peep => ({ name, address, contactId: null });
const nothing = { affectedCount: 1, undo: () => {} };

interface Kept {
  header: Header;
  folder: string;
  body: Partial<Body> & { bodyReps: BodyRep[] };
}
const plain = (...content: Array<number | string>): BodyRep => ({ type: 'plain', isDownloaded: true, content });

export function pretendEngine() {
  const accounts: Account[] = [];
  const folders = new Map<string, Folder[]>();
  const mails: Kept[] = [];
  /** What the app asked for, in short. */
  const asked: string[] = [];
  const sent: Composer[] = [];
  const views = new Set<{ slice: Slice<unknown>; fill: () => unknown[] }>();
  let number = 0;

  /** All lists as they are now, and the word that they are others. */
  const refresh = () => {
    for (const { slice, fill } of views) {
      slice.items.splice(0, Infinity, ...fill());
      slice.onsplice?.();
    }
  };
  function view<S>(fill: () => unknown[], more: object = {}): S {
    const slice = { items: [], status: 'synchronizing', onsplice: null, onchange: null, onstatus: null, oncomplete: null } as unknown as Slice<unknown>;
    // What of it is asked for, and not only once.
    Object.defineProperties(slice, Object.getOwnPropertyDescriptors(more));
    const mine = { slice, fill };
    slice.die = () => void views.delete(mine);
    later(() => {
      views.add(mine);
      slice.items.push(...fill());
      slice.status = 'synced';
      slice.onsplice?.();
      slice.onstatus?.('synced');
      const { oncomplete } = slice;
      slice.oncomplete = null;
      oncomplete?.(0);
    });
    return slice as unknown as S;
  }

  const act = (name: string, which: Header[], how: (kept: Kept) => void) => {
    asked.push(`${name} ${which.map(({ subject }) => subject).join(', ')}`);
    for (const kept of mails.filter(({ header }) => which.some(({ id }) => id === header.id))) how(kept);
    later(refresh);
    return { ...nothing, affectedCount: which.length };
  };
  const remove = (which: Header[]) => act('delete', which, (kept) => mails.splice(mails.indexOf(kept), 1));

  function compose(begun: (composer: Composer) => void, fill: Partial<Composer>, draft?: Kept): Composer {
    const mine = accounts[0]!;
    const { signature, signatureEnabled } = mine.identities[0]!;
    const composer = {
      senderIdentity: mine.identities[0]!, to: [], cc: [], bcc: [], subject: '', attachments: [], hasDraft: !!draft,
      ...fill,
      body: { text: `${fill.body?.text ?? ''}${signatureEnabled && !draft ? `\n\n-- \n${signature}` : ''}`, html: fill.body?.html ?? null },
      addAttachment(file: { name: string; blob: Blob }, done?: (error: unknown) => void) {
        composer.attachments.push(file);
        composer.saveDraft();
        later(() => done?.(null));
        return file;
      },
      removeAttachment: (file: { name: string }) => void composer.attachments.splice(composer.attachments.findIndex(({ name }) => name === file.name), 1),
      saveDraft(done?: () => void) {
        composer.hasDraft = true;
        if (draft) mails.splice(mails.indexOf(draft), 1);
        const { to, cc, bcc, subject, body } = composer;
        draft = add('localdrafts', { author: mine.identities[0]!, to, cc, bcc, subject, isRead: true }, [plain(1, body.text)]);
        asked.push(`save ${subject}`);
        later(refresh);
        done?.();
      },
      finishCompositionSendMessage(done?: (result: object) => void) {
        sent.push(composer);
        if (draft) mails.splice(mails.indexOf(draft), 1);
        const refused = (composer.to ?? []).find(({ address }) => address.startsWith('nobody@'));
        const status: SendStatus = refused ? { state: 'error', err: 'bad-recipient', badAddresses: [refused.address] } : { state: 'success' };
        add(refused ? 'outbox' : 'sent', { author: mine.identities[0]!, to: composer.to, subject: composer.subject, isRead: true, sendStatus: refused ? status : {} }, [plain(1, composer.body.text)]);
        done?.({});
        later(() => (refresh(), api.onbackgroundsendstatus?.({ accountId: mine.id, suid: 'x', emitNotifications: true, ...status })));
      },
      abortCompositionDeleteDraft() {
        asked.push('discard');
        if (draft) mails.splice(mails.indexOf(draft), 1);
        later(refresh);
      },
      die: () => {},
    } as Composer;
    later(() => begun(composer));
    return composer;
  }
  const quoted = ({ header, body }: Kept) => `\n\n${header.author.name} wrote:\n> ${body.bodyReps.map(({ content }) => (Array.isArray(content) ? content.filter((part) => typeof part === 'string').join('\n> ') : '')).join('')}`;

  /** A message into the first folder of its kind of an account. */
  function add(type: Folder['type'], header: Partial<Header>, bodyReps: BodyRep[], body: Partial<Body> = {}, accountId = accounts[0]!.id): Kept {
    const id = `m${++number}`;
    const kept: Kept = { folder: `${accountId}/${type}`, body: { ...body, bodyReps }, header: undefined as unknown as Header };
    const own: Header = {
      id, author: person('Nobody', 'nobody@example.org'), to: [], cc: [], bcc: [], replyTo: null, date: new Date(), subject: '', snippet: null, isRead: false, isStarred: false, isRepliedTo: false, isForwarded: false,
      hasAttachments: !!body.attachments?.length, sendStatus: {}, bytesToDownloadForBodyDisplay: 0,
      ...header,
      makeCopy: () => ({ ...own }),
      getBody: (_options, got) =>
        later(() => {
          const outside = { value: false };
          got({ attachments: [], embeddedImageCount: 0, embeddedImagesDownloaded: true, bodyRepsDownloaded: true, onchange: null, die: () => {}, downloadEmbeddedImages: (done) => done(), showEmbeddedImages: () => {}, checkForExternalImages: () => !outside.value, showExternalImages: () => void asked.push('pictures'), ...body, bodyReps } as Body);
        }),
      setRead: (read) => act(read ? 'read' : 'unread', [own], ({ header }) => void (header.isRead = read)),
      setStarred: (on) => act(on ? 'star' : 'unstar', [own], ({ header }) => void (header.isStarred = on)),
      deleteMessage: () => remove([own]),
      moveMessage: (to) => api.moveMessages([own], to),
      replyToMessage: (mode, begun) => compose(begun, { to: [own.author, ...(mode === 'all' ? (own.to ?? []).filter(({ address }) => address !== accounts[0]!.name) : [])], cc: mode === 'all' ? own.cc : [], subject: `Re: ${own.subject}`, body: { text: quoted(kept), html: null } }),
      forwardMessage: (_mode, begun) => compose(begun, { subject: `Fwd: ${own.subject}`, body: { text: quoted(kept), html: bodyReps.find(({ type }) => type === 'html') ? '<b>As it was</b>' : null } }),
      editAsDraft: (begun) => compose(begun, { to: own.to, cc: own.cc, bcc: own.bcc, subject: own.subject, sendStatus: own.sendStatus, body: { text: String((bodyReps[0]?.content as string[])?.[1] ?? ''), html: null } }, kept),
    };
    kept.header = own;
    mails.push(kept);
    return kept;
  }

  function addAccount(address: string, name = 'Ada Lovelace', type: Account['type'] = 'imap+smtp'): Account {
    const account: Account = {
      id: String(accounts.length), type, name: address, username: address, syncRange: 'auto', syncInterval: 0, notifyOnNew: true, playSoundOnSend: false, problems: [],
      identities: [{ name, address, signature: null, signatureEnabled: false, modifyIdentity: (changes) => void (asked.push(`identity ${JSON.stringify(changes)}`), Object.assign(account.identities[0]!, changes)) }],
      servers: [
        { type: 'imap', connInfo: { hostname: 'imap.example.org', port: 993, crypto: 'ssl' } },
        { type: 'smtp', connInfo: { hostname: 'smtp.example.org', port: 587, crypto: 'starttls' } },
      ],
      modifyAccount(changes, done) {
        asked.push(`account ${JSON.stringify(changes)}`);
        Object.assign(account, changes);
        if (changes.setAsDefault) accounts.sort((a) => (a === account ? -1 : 1));
        later(() => (refresh(), done?.()));
      },
      clearProblems: () => void asked.push('try again'),
      deleteAccount() {
        accounts.splice(accounts.indexOf(account), 1);
        later(refresh);
      },
    };
    accounts.push(account);
    const kinds: Array<[Folder['type'], string]> = [['inbox', 'Inbox'], ['drafts', 'Drafts'], ['localdrafts', 'Drafts on this phone'], ['outbox', 'Outbox'], ['sent', 'Sent'], ['junk', 'Junk'], ['trash', 'Trash'], ['normal', 'Projects']];
    folders.set(
      account.id,
      kinds.map(([type, name], depth) => {
        const id = `${account.id}/${type}`;
        return {
          id, name, path: name, type, depth: depth === 7 ? 1 : 0, lastSyncedAt: new Date(), selectable: true, isValidMoveTarget: type !== 'localdrafts' && type !== 'outbox',
          get unread() {
            return mails.filter(({ folder, header }) => folder === id && !header.isRead).length;
          },
        };
      }),
    );
    return account;
  }

  const inFolder = ({ id }: Folder): Header[] => mails.filter(({ folder }) => folder === id).map(({ header }) => header).sort((a, b) => Number(b.date) - Number(a.date));
  const growing = { atTop: true, atBottom: true, userCanGrowDownwards: false, pendingRequestCount: 0, requestGrowth: (_by: number, server: boolean) => void asked.push(`grow${server ? ' from server' : ''}`), refresh: () => void asked.push('refresh'), maybeRequestBodies: () => {} };

  const api: MailApi = {
    onbadlogin: null, oncronsyncstart: null, oncronsyncstop: null, onbackgroundsendstatus: null,
    viewAccounts: () => view(() => accounts, { get defaultAccount() { return accounts[0]; }, getAccountById: (id: string) => accounts.find((one) => one.id === id) ?? null }),
    viewFolders: (_mode, account) => view(() => folders.get(account.id) ?? [], { getFirstFolderWithType: (type: string) => folders.get(account.id)?.find((one) => one.type === type) ?? null }),
    viewFolderMessages: (folder) => view(() => inFolder(folder), growing),
    searchFolderMessages: (folder, words, where) =>
      view(
        () =>
          inFolder(folder).flatMap((header): Matched[] => {
            const has = (text?: string | null) => !!text?.toLowerCase().includes(words.toLowerCase());
            const found = (where.author && has(header.author.name)) || (where.recipients && header.to?.some(({ name }) => has(name))) || (where.subject && has(header.subject)) || (where.body && has(header.snippet));
            return found ? [{ header, matches: {} }] : [];
          }),
        growing,
      ),
    learnAboutAccount: ({ emailAddress }, learned) => later(() => (emailAddress.endsWith('@mail.test') ? learned({ result: 'need-password', configInfo: { type: 'imap+smtp', incoming: { username: emailAddress } } }) : learned({ result: 'no-config-info', configInfo: null }))),
    tryToCreateAccount({ emailAddress, displayName, password }, config, done) {
      asked.push(`create ${JSON.stringify(config)}`);
      later(() => {
        if (password !== 'pretend') return done('bad-user-or-pass', { server: 'imap.mail.test' });
        const account = addAccount(emailAddress, displayName, config!.type);
        refresh();
        done(null, null, account);
      });
    },
    deleteMessages: remove,
    moveMessages: (which, to) => act(`move to ${to.name}:`, which, (kept) => void (kept.folder = to.id)),
    markMessagesRead: (which, read) => act(read ? 'read' : 'unread', which, ({ header }) => void (header.isRead = read)),
    markMessagesStarred: (which, on) => act(on ? 'star' : 'unstar', which, ({ header }) => void (header.isStarred = on)),
    beginMessageComposition: (_message, _folder, _options, begun) => compose(begun, {}),
    sendOutboxMessages: () => void asked.push('send outbox'),
    setOutboxSyncEnabled: (_account, on) => void asked.push(`outbox ${on ? 'on' : 'off'}`),
    parseMailbox(text) {
      const [, name = '', address = ''] = /^\s*(?:"?([^"<]*?)"?\s*)?<([^>]*)>\s*$/.exec(text) ?? [];
      return address ? { name, address } : text.includes('@') ? { name: '', address: text.trim() } : null;
    },
    setInteractive: () => {},
    useLocalizedStrings: () => {},
    utils: {
      linkifyPlain: (text, doc) =>
        text.split(/(https?:\/\/[^\s]+[^\s.,])/).map((part, at) => {
          if (at % 2 === 0) return doc.createTextNode(part);
          const link = doc.createElement('a');
          link.setAttribute('ext-href', part);
          link.textContent = part;
          return link;
        }),
      linkifyHTML: () => {},
    },
  };
  const bed: { heard?: (key: string, locks: Array<{ unlock(): void }>) => void } = {};
  window.mailEngine = { api, part: () => ({ on: (_name, heard) => void (bed.heard = heard) }) };
  return {
    api, accounts, mails, asked, sent, addAccount, add, refresh, plain,
    folders: (accountId = accounts[0]!.id) => folders.get(accountId)!,
    /** A check in the background: takes a lock, and tells what it found. */
    synced(updates: Synced['updates'], unlock: () => void = () => {}) {
      const accountIds = accounts.map(({ id }) => id);
      bed.heard?.(`id${accountIds.join(' ')}`, [{ unlock }]);
      refresh();
      api.oncronsyncstop?.({ accountIds, ...(updates ? { updates } : {}) });
    },
  };
}
export type PretendEngine = ReturnType<typeof pretendEngine>;

const PAPER = `<div style="width:600px"><h1 style="color:#c00">The weekly paper</h1><p>Hello <b>Ada</b>, <a class="moz-external-link" ext-href="https://example.org/story">read the story</a>.</p>
<img class="moz-external-image" ext-src="https://example.org/seen.gif" width="40" height="40"><table width="580"><tr><td>One</td><td>Two</td><td>Three</td></tr></table></div>`;

/** Some letters to look at. */
export function fillMail(engine: PretendEngine, now = Date.now()): void {
  const { add, addAccount, plain } = engine;
  const ada = addAccount('ada@mail.test');
  const me = person('', ada.name);
  const ago = (minutes: number) => new Date(now - minutes * MINUTE);
  add('inbox', { author: person('Mary Somerville', 'mary@example.org'), to: [me], date: ago(4), subject: 'Tea on Friday?', snippet: 'Shall we meet at four? I would bring the new book.' }, [plain(1, 'Shall we meet at four? I would bring the new book.\n\nMary')]);
  const file = { filename: 'wheels.csv', mimetype: 'text/csv', sizeEstimateInBytes: 2300, isDownloaded: false, isDownloadable: true, _file: null } as unknown as Attachment;
  file.download = (done) => {
    Object.assign(file, { isDownloaded: true, _file: new Blob(['Name,Teeth\n'], { type: 'text/csv' }) });
    done();
  };
  add('inbox', { author: person('Charles Babbage', 'charles@example.org'), to: [me, person('Mary Somerville', 'mary@example.org')], cc: [person('Luigi Menabrea', 'luigi@example.org')], date: ago(130), subject: 'The plans for the engine', snippet: 'Dear Ada, here are the plans. See https://example.org/engine for more.', isStarred: true }, [
    plain(65537, 'Dear Ada,\n\nhere are the plans. See https://example.org/engine for more.\n\nYours, Charles', 20, 'When will it be ready?\nI am curious.', 276, 'Soon.', 258, '-- \nCharles Babbage\nLondon'),
  ], { attachments: [file] });
  add('inbox', { author: person('The Paper', 'paper@example.org'), to: [me], date: ago(1500), subject: 'The weekly paper', snippet: 'Hello Ada, read the story.', isRead: true }, [{ type: 'html', isDownloaded: true, content: PAPER }]);
  for (let n = 1; n <= 40; n++) add('inbox', { author: person(`Writer ${n % 9}`, `writer${n % 9}@example.org`), to: [me], date: ago(3000 + n * 700), subject: `Letter ${n}`, snippet: `This is letter number ${n}.`, isRead: n % 7 !== 0 }, [plain(1, `This is letter number ${n}.`)]);
  add('sent', { author: me, to: [person('Charles Babbage', 'charles@example.org')], date: ago(3000), subject: 'Notes', snippet: 'My notes.', isRead: true }, [plain(1, 'My notes.')]);
}

/** `?empty` begins without an account, `?two` with two. `?new=mailto:…` opens the page as another app does. */
export function pretendMail(): PretendPhone | null {
  const pretend = pretendWhereNeeded();
  if (!pretend) return null;
  const search = new URLSearchParams(location.search);
  const engine = pretendEngine();
  if (!search.has('empty')) fillMail(engine);
  if (search.has('two')) engine.addAccount('office@example.org');
  pretend.contacts.set('1', { id: '1', givenName: ['Ada'], familyName: ['King'], name: ['Ada King'], email: [{ type: ['home'], value: 'king@example.org' }] });
  pretend.contacts.set('2', { id: '2', givenName: ['Mary'], familyName: ['Somerville'], name: ['Mary Somerville'], email: [{ type: ['home'], value: 'mary@example.org' }] });
  const url = search.get('new');
  if (url) pretend.send('activity', pretendActivity('new', { type: 'mail', url }));
  return pretend;
}
