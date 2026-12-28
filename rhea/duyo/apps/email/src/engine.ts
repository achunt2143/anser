/** Gaia's mail engine (rhea/apps/email/js/ext), as this app sees it. It works in a worker; vite.plugin.mjs puts it into two files. */

export interface Peep {
  name: string;
  address: string;
  contactId?: string | null;
}

export interface Identity {
  name: string;
  address: string;
  signature: string | null;
  signatureEnabled: boolean;
  modifyIdentity(changes: { name?: string; signature?: string; signatureEnabled?: boolean }, done?: () => void): void;
}

export interface Server {
  type: 'imap' | 'pop3' | 'smtp' | 'activesync';
  connInfo: { hostname?: string; server?: string; port?: number; crypto?: 'plain' | 'starttls' | 'ssl' | boolean };
  activeConns?: number;
}

export interface AccountChanges {
  password?: string;
  outgoingPassword?: string;
  username?: string;
  outgoingUsername?: string;
  syncInterval?: number;
  syncRange?: string;
  notifyOnNew?: boolean;
  playSoundOnSend?: boolean;
  setAsDefault?: boolean;
}

export interface Account {
  id: string;
  type: 'imap+smtp' | 'pop3+smtp' | 'activesync';
  name: string;
  username: string;
  syncRange: string;
  syncInterval: number;
  notifyOnNew: boolean;
  playSoundOnSend: boolean;
  problems: string[];
  identities: Identity[];
  servers: Server[];
  modifyAccount(changes: AccountChanges, done?: () => void): void;
  clearProblems(done?: () => void): void;
  deleteAccount(): void;
}

export type FolderType = 'inbox' | 'drafts' | 'localdrafts' | 'outbox' | 'sent' | 'trash' | 'junk' | 'archive' | 'account' | 'nomail' | 'normal' | 'queue' | 'starred' | 'important';

export interface Folder {
  id: string;
  name: string;
  path: string;
  type: FolderType;
  depth: number;
  unread: number;
  lastSyncedAt: Date | null;
  selectable: boolean;
  isValidMoveTarget: boolean;
}

export interface SendStatus {
  state?: 'pending' | 'sending' | 'success' | 'error' | 'syncDone';
  err?: string | null;
  badAddresses?: string[] | null;
}

/** What was done to messages, and can be undone. */
export interface Undoable {
  affectedCount: number;
  undo(): void;
}

export interface Header {
  id: string;
  author: Peep;
  to: Peep[] | null;
  cc: Peep[] | null;
  bcc: Peep[] | null;
  replyTo: unknown;
  date: Date;
  subject: string | null;
  snippet: string | null;
  isRead: boolean;
  isStarred: boolean;
  isRepliedTo: boolean;
  isForwarded: boolean;
  hasAttachments: boolean;
  sendStatus: SendStatus;
  bytesToDownloadForBodyDisplay: number;
  makeCopy(): Header;
  getBody(options: { downloadBodyReps: boolean }, got: (body: Body | null) => void): void;
  setRead(read: boolean): Undoable;
  setStarred(starred: boolean): Undoable;
  deleteMessage(): Undoable;
  moveMessage(to: Folder): Undoable;
  replyToMessage(mode: 'sender' | 'all' | null, begun: (composer: Composer) => void): Composer;
  forwardMessage(mode: 'inline', begun: (composer: Composer) => void): Composer;
  editAsDraft(begun: (composer: Composer) => void): Composer;
}

/** What a search found, with the parts of the text it was found in. */
export interface Matched {
  header: Header;
  matches: Record<string, unknown>;
}

export interface Attachment {
  filename: string;
  mimetype: string;
  sizeEstimateInBytes: number;
  isDownloaded: boolean;
  isDownloadable: boolean;
  /** Where it was saved: which storage, and the name in it. */
  _file: [string, string] | Blob | null;
  download(done: () => void, progress: null, tellDownloads: boolean): void;
}

export interface BodyRep {
  type: 'plain' | 'html' | 'fake';
  isDownloaded: boolean;
  /** For plain text: kinds and texts in turn. For HTML: what is left of it when all that could harm is gone. */
  content: Array<number | string> | string | null;
}

export interface Body {
  bodyReps: BodyRep[];
  bodyRepsDownloaded: boolean;
  attachments: Attachment[];
  embeddedImageCount: number;
  embeddedImagesDownloaded: boolean;
  downloadEmbeddedImages(done: () => void): void;
  showEmbeddedImages(inside: HTMLElement, loaded?: () => void): void;
  checkForExternalImages(inside: HTMLElement): boolean;
  showExternalImages(inside: HTMLElement, loaded?: () => void): void;
  onchange: ((detail: unknown, body: Body) => void) | null;
  die(): void;
}

/** A file in a mail that is being written. */
export interface Enclosed {
  name: string;
  blob: { size: number; type: string };
}

export interface Composer {
  senderIdentity: Identity;
  to: Peep[] | null;
  cc: Peep[] | null;
  bcc: Peep[] | null;
  subject: string | null;
  body: { text: string; html: string | null };
  attachments: Enclosed[];
  sendStatus?: SendStatus;
  hasDraft: boolean;
  addAttachment(file: { name: string; blob: Blob }, done?: (error: unknown) => void): Enclosed;
  removeAttachment(file: Enclosed, done?: () => void): void;
  saveDraft(done?: () => void): void;
  finishCompositionSendMessage(done?: (result: { sendStatus?: SendStatus }) => void): void;
  abortCompositionDeleteDraft(done?: () => void): void;
  die(): void;
}

/** A list the engine keeps as it is now. */
export interface Slice<T> {
  items: T[];
  status: 'new' | 'synchronizing' | 'synced' | 'syncfailed' | 'syncblocked';
  onsplice: (() => void) | null;
  onchange: ((item: T, at: number) => void) | null;
  onstatus: ((status: string) => void) | null;
  oncomplete: ((news: number) => void) | null;
  die(): void;
}

export interface Accounts extends Slice<Account> {
  defaultAccount: Account | undefined;
  getAccountById(id: string): Account | null;
}

export interface Folders extends Slice<Folder> {
  getFirstFolderWithType(type: FolderType): Folder | null;
}

export interface Messages<T = Header> extends Slice<T> {
  atTop: boolean;
  atBottom: boolean;
  userCanGrowDownwards: boolean;
  pendingRequestCount: number;
  headerCount?: number;
  requestGrowth(direction: 1 | -1, fromServer: boolean): void;
  maybeRequestBodies(from: number, to: number, options: { maximumBytesToFetch?: number }, done?: () => void): void;
  refresh(): void;
}

export interface ServerConfig {
  hostname?: string;
  port?: number;
  socketType?: 'SSL' | 'STARTTLS' | 'plain';
  username: string;
  password?: string;
  authentication?: string;
  server?: string;
}

export interface Config {
  type: Account['type'];
  incoming: ServerConfig;
  outgoing?: ServerConfig;
  oauth2Settings?: unknown;
}

export interface Synced {
  accountIds: string[];
  updates?: Array<{ id: string; address: string; count: number; latestMessageInfos: Array<{ from: string; subject: string | null; date: number; accountId: string; messageSuid: string }> }>;
}

export interface Sending extends SendStatus {
  accountId: string;
  suid: string;
  emitNotifications?: boolean;
}

export interface Search {
  author: boolean;
  recipients: boolean;
  subject: boolean;
  body: boolean;
}

export interface MailApi {
  onbadlogin: ((account: Account, problem: string, side: 'incoming' | 'outgoing') => void) | null;
  oncronsyncstart: ((accountIds: string[]) => void) | null;
  oncronsyncstop: ((results: Synced) => void) | null;
  onbackgroundsendstatus: ((sending: Sending) => void) | null;
  viewAccounts(realOnly: boolean): Accounts;
  viewFolders(mode: 'account', account: Account): Folders;
  viewFolderMessages(folder: Folder): Messages;
  searchFolderMessages(folder: Folder, words: string, where: Search): Messages<Matched>;
  learnAboutAccount(who: { emailAddress: string }, learned: (what: { result: 'need-password' | 'need-oauth2' | 'no-config-info'; configInfo: Config | null }) => void): void;
  tryToCreateAccount(
    who: { displayName: string; emailAddress: string; password?: string; outgoingPassword?: string },
    config: Config | null,
    done: (error: string | null, details: { server?: string; status?: number } | null, account?: Account) => void,
  ): void;
  deleteMessages(which: Header[]): Undoable;
  moveMessages(which: Header[], to: Folder): Undoable;
  markMessagesRead(which: Header[], read: boolean): Undoable;
  markMessagesStarred(which: Header[], starred: boolean): Undoable;
  beginMessageComposition(message: Header | null, folder: Folder | null, options: null, begun: (composer: Composer) => void): Composer;
  sendOutboxMessages(account: Account, done?: () => void): void;
  setOutboxSyncEnabled(account: Account, on: boolean, done?: () => void): void;
  parseMailbox(text: string): Peep | null;
  setInteractive(): void;
  useLocalizedStrings(strings: object): void;
  utils: { linkifyPlain(text: string, doc: Document): Node[]; linkifyHTML(doc: Document): void };
}

/** The locks that the engine took to stay awake for a check, and hands over to be let go of afterwards. */
export type Lock = { unlock(): void };

interface Loaded {
  api: MailApi;
  part(id: 'ext/evt'): { on(name: 'cronSyncWakeLocks', heard: (key: string, locks: Lock[]) => void): void };
}

declare global {
  interface Window {
    mailEngine?: Loaded;
  }
}

/** Loads the engine. What it says in the texts it writes itself comes from here. */
export async function startEngine(): Promise<Loaded> {
  if (!window.mailEngine) {
    await new Promise<void>((done, failed) => {
      const script = document.createElement('script');
      script.src = '/engine.js';
      script.onload = () => done();
      script.onerror = () => failed(new Error('The mail engine is not there'));
      document.head.append(script);
    });
  }
  const loaded = window.mailEngine!;
  loaded.api.useLocalizedStrings({
    wrote: '{name} wrote',
    originalMessage: 'Original message',
    forwardHeaderLabels: { subject: 'Subject', date: 'Date', from: 'From', replyTo: 'Reply-To', to: 'To', cc: 'Cc' },
    folderNames: { inbox: 'Inbox', outbox: 'Outbox', sent: 'Sent', drafts: 'Drafts', trash: 'Trash', queue: 'Unsent', junk: 'Junk', archives: 'Archive', localdrafts: 'Drafts on this phone' },
  });
  return loaded;
}
