import { answer, onActivity, onMessage, onShown, phone, type Activity, type Request, type Stack } from '#kit';
import { view, type Component, type ComponentDefinition } from '@duyojs/duyo';

import { listen, seen, tellShutOut, type Noted } from '../background.js';
import type { Account, Composer, Folder, Header, Messages, Sending, Undoable } from '../engine.js';
import { account, allAccounts, api, folderOf, follow, onMail, ready, show, shown, shutOut } from '../mail.js';
import { isFresh, isOurs, lastLooked, many, readMailto, subjectOf, whoIn } from '../model.js';
import type { Line } from '../parts.js';
import './Compose.js';
import type { Begin } from './Compose.js';
import './Drawer.js';
import './Folders.js';
import './Password.js';
import './Reader.js';
import './Search.js';
import './Settings.js';
import './SetUp.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';

interface Asked {
  type?: string;
  url?: string;
  URI?: string;
  blobs?: Blob[];
  filenames?: Array<string | null>;
}

/** So much of each message is fetched while it is only passed by: enough for the line under its subject. */
const FOR_A_LOOK = 4096;

/** One folder, its messages the newest first. */
export default view(spec, {
  create() {
    this.inherited();
    this.account = null as Account | null;
    this.folder = null as Folder | null;
    this.slice = null as Messages | null;
    this.chosen = null as Set<string> | null;
    this.tops = 0;
    this.onDestroy(onMail(() => this.mailChanged()));
    this.onDestroy(onShown((is) => is && this.cameToSight()));
    this.ready = this.begin();
    onActivity<Asked>((asked) => void this.ready.then(() => this.activityCame(asked)));
    onMessage<{ clicked?: boolean; data?: Noted }>('notification', ({ clicked, data }) => clicked && data && void this.showNoted(data));
  },
  async begin() {
    try {
      await ready();
    } catch (error) {
      this.$.empty.setContent('Mail does not work');
      this.$.empty.setDetail(String(error));
      return;
    }
    if (this.destroyed) return;
    listen({ came: (id, count) => this.newsCame(id, count), open: (what) => void this.showNoted(what), say: (words) => this.say(words), sending: (status) => this.sending(status) });
    api.onbadlogin = (which, problem, side) => this.refused(which, problem, side);
    if (!document.hidden) this.cameToSight();
  },
  destroy() {
    (this.slice as Messages | null)?.die();
    return this.inherited();
  },
  /** Woken only to look for mail, the app draws nothing and asks for nothing more. */
  cameToSight() {
    if (!api) return;
    api.setInteractive();
    if (!this.folder) this.mailChanged();
    else if (this.isInbox()) void seen((this.account as Account).id);
    const [out] = [...shutOut.keys()].map((id) => account(id)).filter((one) => !!one);
    if (out) this.askPassword(out);
  },
  isInbox(): boolean {
    return (this.folder as Folder | null)?.type === 'inbox';
  },

  // ---- Accounts and folders
  mailChanged() {
    if (this.destroyed || (document.hidden && !this.folder)) return;
    const now = shown();
    if (now !== this.account) {
      this.account = now;
      this.folder = null;
    }
    if (!now) {
      if (allAccounts().length) return;
      (this.slice as Messages | null)?.die();
      this.slice = null;
      this.$.list.setLines([]);
      this.$.page.setShowing(false);
      this.setUp(true);
      return;
    }
    const inbox = folderOf('inbox');
    if (!this.folder && inbox) this.openFolder(inbox);
    this.drawHead();
  },
  openFolder(folder: Folder) {
    this.endChoosing();
    (this.slice as Messages | null)?.die();
    const slice = api.viewFolderMessages(folder);
    this.folder = folder;
    this.slice = slice;
    this.failed = false;
    this.$.news.setShowing(false);
    this.$.list.setTop((this.tops as number) + 1);
    this.tops = this.$.list.top;
    follow(slice, () => slice === this.slice && this.draw());
    if (folder.type === 'inbox' && !document.hidden) void seen((this.account as Account).id);
    this.drawHead();
    this.draw();
  },
  folderChosen(_sender: Component, event: Record<string, unknown>) {
    this.$.drawer.setOpen(false);
    if (event['value'] !== this.folder) this.openFolder(event['value'] as Folder);
    return true;
  },
  async accountChosen(_sender: Component, event: Record<string, unknown>) {
    this.$.drawer.setOpen(false);
    await show(event['value'] as Account);
  },
  setUp(first: boolean) {
    if (this.pages().pages.some((panel: Component) => panel.children[0]?.kind === 'Mail.SetUp')) return;
    this.push({ kind: 'Mail.SetUp', first, onClosed: 'setUpLeft', onDone: 'accountMade' }, !first);
  },
  /** Closing the first page is leaving the app. */
  setUpLeft(sender: Component) {
    if (this.waiting) this.finish(false);
    this.waiting = null;
    this.pages().pop(sender);
    return true;
  },
  async accountMade(_sender: Component, event: Record<string, unknown>) {
    await show(event['value'] as Account);
    if (this.destroyed) return;
    this.pages().clear();
    const waiting = this.waiting as (() => void) | null;
    this.waiting = null;
    waiting?.();
  },

  // ---- The list
  lines(): Line[] {
    const folder = this.folder as Folder | null;
    return ((this.slice as Messages | null)?.items ?? []).map((header) => ({ id: header.id, header, who: whoIn(header, folder), subject: subjectOf(header), snippet: header.snippet ?? '', fresh: isFresh(header, folder) }));
  },
  drawHead() {
    const folder = this.folder as Folder | null;
    const chosen = this.chosen as Set<string> | null;
    this.$.header.setAction(chosen ? 'close' : 'menu');
    this.$.header.setActionLabel(chosen ? 'Done' : 'Folders');
    this.$.header.setContent(chosen ? (chosen.size ? `${chosen.size} selected` : 'None selected') : !folder ? 'E-Mail' : folder.unread && !isOurs(folder) ? `${folder.name} (${folder.unread})` : folder.name);
    this.$.search.setShowing(!chosen);
    this.$.write.setShowing(!chosen);
    this.$.said.setContent(!folder || folder.type === 'localdrafts' ? '' : folder.type === 'outbox' ? 'Mail that is still to be sent' : lastLooked(folder.lastSyncedAt));
    this.$.refresh.setShowing(folder?.type !== 'localdrafts');
  },
  draw() {
    const slice = this.slice as Messages | null;
    const folder = this.folder as Folder | null;
    if (this.destroyed || !slice || !folder) return;
    const lines = this.lines();
    const busy = slice.status === 'synchronizing' || slice.status === 'new';
    if (slice.status === 'syncfailed' && !this.failed) this.say(navigator.onLine ? 'The mail server cannot be reached.' : 'The phone is offline.');
    this.failed = slice.status === 'syncfailed';
    const chosen = this.chosen as Set<string> | null;
    // What somebody else deleted cannot be chosen any more.
    if (chosen) for (const id of [...chosen]) if (!lines.some((line: Line) => line.id === id)) chosen.delete(id);
    this.$.list.setLines(lines);
    this.$.list.setChosen(chosen && new Set(chosen));
    this.$.page.setShowing(lines.length > 0);
    this.$.empty.setShowing(!lines.length);
    this.$.empty.setContent(busy ? 'Loading…' : 'No mail in this folder');
    this.$.more.setShowing(slice.atBottom && slice.userCanGrowDownwards && !busy && !chosen);
    this.$.refresh.set('classes', busy || this.sendingNow ? 'mail-busy' : '');
    this.$.refresh.setDisabled(busy || !!this.sendingNow);
    this.$.choose.setShowing(lines.length > 0);
    this.$.foot.setShowing(!chosen);
    this.$.tools.setShowing(!!chosen);
    this.drawHead();
    if (chosen) this.drawTools();
    const wanted = this.wanted as string | null;
    const found = wanted && lines.find(({ id }: Line) => id === wanted);
    if (found) {
      this.wanted = null;
      this.open(found.header);
    }
  },
  inSight(_sender: Component, event: Record<string, unknown>) {
    const slice = this.slice as Messages | null;
    if (!slice) return true;
    const { from, to } = event as { from: number; to: number };
    slice.maybeRequestBodies(from, to, { maximumBytesToFetch: FOR_A_LOOK });
    // The next ones are on the phone already; only what is older than those has to be asked for.
    if (to >= slice.items.length && !slice.atBottom && !slice.pendingRequestCount) slice.requestGrowth(1, false);
    return true;
  },
  moreTapped() {
    const slice = this.slice as Messages;
    if (!navigator.onLine) this.say('The phone is offline.');
    else if (!slice.pendingRequestCount) slice.requestGrowth(1, true);
    return true;
  },
  refreshTapped() {
    if (shutOut.has((this.account as Account).id)) this.askPassword(this.account as Account);
    else if (!navigator.onLine) this.say('The phone is offline.');
    else if ((this.folder as Folder).type === 'outbox') {
      this.sendingNow = true;
      this.draw();
      api.sendOutboxMessages(this.account as Account);
    } else (this.slice as Messages).refresh();
    return true;
  },
  sending(status: Sending) {
    if (status.accountId !== (this.account as Account | null)?.id) return;
    this.sendingNow = status.state === 'sending';
    this.draw();
  },
  /** Mail came while the app is in front. Whoever has scrolled down is told, and stays where they are. */
  newsCame(accountId: string, count: number): boolean {
    if (this.isInbox()) {
      void seen(accountId);
      const scrolled = document.querySelector('.mail-lines')?.parentElement?.scrollTop ?? 0;
      if (count && scrolled > 40) {
        this.$.news.setContent(many(count, 'new mail'));
        this.$.news.setShowing(true);
      }
    } else if (count) this.say(`${many(count, 'new mail')} in the inbox`);
    return true;
  },
  newsTapped() {
    this.$.news.setShowing(false);
    this.$.list.setTop(++(this.tops as number));
    return true;
  },

  // ---- Choosing several
  headerTapped() {
    if (this.chosen) this.endChoosing();
    else this.$.drawer.setOpen(true);
    return true;
  },
  drawerLeft() {
    this.$.drawer.setOpen(false);
    return true;
  },
  chooseTapped() {
    this.startChoosing();
    return true;
  },
  lineHeld(_sender: Component, event: Record<string, unknown>) {
    if (!this.chosen) this.startChoosing((event['value'] as Line).id);
    return true;
  },
  startChoosing(first?: string) {
    if (this.sendingNow) return;
    this.chosen = new Set(first ? [first] : []);
    // What is about to be deleted must not leave meanwhile.
    if ((this.folder as Folder).type === 'outbox') api.setOutboxSyncEnabled(this.account as Account, false);
    this.draw();
  },
  endChoosing() {
    if (!this.chosen) return;
    this.chosen = null;
    if ((this.folder as Folder).type === 'outbox') api.setOutboxSyncEnabled(this.account as Account, true);
    this.draw();
  },
  picked(): Header[] {
    const chosen = this.chosen as Set<string>;
    return (this.slice as Messages).items.filter(({ id }) => chosen.has(id));
  },
  drawTools() {
    const picked = this.picked();
    const { type } = this.folder as Folder;
    const own = type === 'outbox' || type === 'localdrafts';
    const starred = picked.length > 0 && picked.every(({ isStarred }: Header) => isStarred);
    const read = picked.length > 0 && picked.every(({ isRead }: Header) => isRead);
    this.$.star.setIcon(starred ? 'star-on' : 'star');
    this.$.star.set('attributes', { 'aria-label': starred ? 'Remove star' : 'Add star' });
    this.$.read.set('attributes', { 'aria-label': read ? 'Mark as unread' : 'Mark as read' });
    this.$.read.setIcon(read ? 'mail' : 'tick');
    for (const tool of [this.$.star, this.$.read, this.$.move]) {
      tool.setShowing(!own);
      tool.setDisabled(!picked.length);
    }
    this.$.delete.setDisabled(!picked.length);
  },
  /** With several, all become what one of them is not yet. */
  starTapped() {
    const picked = this.picked();
    const on = !picked.every(({ isStarred }: Header) => isStarred);
    this.done(api.markMessagesStarred(picked, on), on ? 'starred' : 'without star');
    return true;
  },
  readTapped() {
    const picked = this.picked();
    const on = !picked.every(({ isRead }: Header) => isRead);
    this.done(api.markMessagesRead(picked, on), on ? 'marked as read' : 'marked as unread');
    return true;
  },
  deleteTapped() {
    const count = (this.chosen as Set<string>).size;
    this.$.ask.setContent(count === 1 ? 'Delete this mail?' : `Delete these ${count} mails?`);
    this.$.ask.setOpen(true);
    return true;
  },
  deleteConfirmed() {
    this.$.ask.setOpen(false);
    this.done(api.deleteMessages(this.picked()), 'deleted');
    return true;
  },
  moveTapped() {
    this.push({ kind: 'Mail.Folders', from: this.folder, onClosed: 'pageClosed', onChosen: 'moveChosen' });
    return true;
  },
  moveChosen(sender: Component, event: Record<string, unknown>) {
    this.pages().pop(sender);
    this.done(api.moveMessages(this.picked(), event['value'] as Folder), 'moved');
    return true;
  },
  done(what: Undoable, words: string) {
    this.endChoosing();
    if (what.affectedCount) this.say(`${many(what.affectedCount, 'mail')} ${words}`);
  },

  // ---- Pages
  pages(): Stack {
    return this.$.pages as unknown as Stack;
  },
  push(definition: ComponentDefinition, slide = true): Component {
    return this.pages().push(definition, this as unknown as Component, slide);
  },
  pageClosed(sender: Component) {
    this.pages().pop(sender);
    return true;
  },
  say(words: string) {
    this.$.toast.say(words);
  },
  said(_sender: Component, event: Record<string, unknown>) {
    this.say(String(event['value']));
    return true;
  },
  lineTapped(_sender: Component, event: Record<string, unknown>) {
    const { header, id } = event['value'] as Line;
    const chosen = this.chosen as Set<string> | null;
    if (chosen) {
      if (!chosen.delete(id)) chosen.add(id);
      this.draw();
    } else this.open(header);
    return true;
  },
  open(header: Header) {
    const folder = this.folder as Folder;
    if (folder.type === 'localdrafts' || folder.type === 'outbox') {
      if (header.sendStatus?.state === 'sending') return;
      this.compose({ start: (begun: (composer: Composer) => void) => header.editAsDraft(begun) } satisfies Begin);
      return;
    }
    this.push({
      kind: 'Mail.Reader',
      header: header.makeCopy(),
      folder,
      beside: (id: string, by: number) => {
        const items = (this.slice as Messages).items;
        const at = items.findIndex((one) => one.id === id);
        return at < 0 ? null : (items[at + by] ?? null);
      },
      onClosed: 'pageClosed',
      onCompose: 'composeAsked',
      onSaid: 'said',
    });
  },
  searchTapped() {
    if (this.folder) this.push({ kind: 'Mail.Search', folder: this.folder, onClosed: 'pageClosed', onOpen: 'foundOpened' });
    return true;
  },
  /** The neighbours of something found are those in the search, which has them. */
  foundOpened(_sender: Component, event: Record<string, unknown>) {
    const { header, beside } = event as { header: Header; beside: unknown };
    this.push({ kind: 'Mail.Reader', header: header.makeCopy(), folder: this.folder, beside, onClosed: 'pageClosed', onCompose: 'composeAsked', onSaid: 'said' });
    return true;
  },
  settingsTapped() {
    this.$.drawer.setOpen(false);
    this.push({ kind: 'Mail.Settings', onClosed: 'pageClosed', onAdd: 'addAccount' });
    return true;
  },
  addAccount() {
    this.setUp(false);
    return true;
  },

  // ---- Writing
  compose(begin: Begin, slide = true) {
    this.push({ kind: 'Mail.Compose', begin, onClosed: 'composeClosed', onSent: 'composeSent', onSaid: 'said' }, slide);
  },
  composeAsked(_sender: Component, event: Record<string, unknown>) {
    this.compose(event['value'] as Begin);
    return true;
  },
  writeTapped() {
    if (this.folder) this.compose({ start: this.anew() });
    return true;
  },
  anew(): Begin['start'] {
    return (begun: (composer: Composer) => void) => api.beginMessageComposition(null, this.folder as Folder, null, begun);
  },
  composeClosed(sender: Component) {
    if (this.asked) this.finish(false);
    this.pages().pop(sender);
    return true;
  },
  composeSent(sender: Component) {
    if (this.asked) this.finish(true);
    this.pages().pop(sender);
    return true;
  },

  // ---- What others ask for
  activityCame(asked: Activity<Asked>) {
    this.asked = asked;
    const { name, data } = asked.source;
    const url = data.url ?? data.URI ?? '';
    const write = () => {
      const mail = name === 'share' && data.type === 'url' ? { to: '', cc: '', bcc: '', subject: '', body: url } : readMailto(url);
      this.compose({ start: this.anew(), mail, files: (data.blobs ?? []).map((blob, at) => ({ blob, name: data.filenames?.[at] ?? (blob as File).name ?? '' })) }, false);
    };
    this.pages().clear();
    this.mailChanged();
    if (this.folder) write();
    else {
      // First an account, then the mail.
      this.waiting = write;
      this.setUp(true);
    }
  },
  finish(sent: boolean) {
    const asked = this.asked as Activity<Asked> | null;
    this.asked = null;
    if (sent) asked?.postResult(true);
    else asked?.postError('ActivityCanceled');
  },
  async showNoted(what: Noted) {
    const self = await answer(phone<{ mozApps: { getSelf(): Request<{ launch(): void } | null> } }>().mozApps.getSelf());
    self?.launch();
    await this.ready;
    const which = account(what.accountId);
    if (!which || this.destroyed) return;
    this.pages().clear();
    await show(which);
    this.mailChanged();
    const folder = folderOf(what.kind === 'outbox' ? 'outbox' : 'inbox');
    if (!folder) return;
    this.wanted = what.kind === 'message' ? what.messageId : null;
    if (folder !== this.folder) this.openFolder(folder);
    else if (folder.type === 'inbox') void seen(what.accountId);
    this.draw();
    if (what.kind === 'password' && shutOut.has(which.id)) this.askPassword(which);
  },

  /** The server no longer lets an account in. */
  refused(which: Account, problem: string, side: string) {
    shutOut.set(which.id, { problem, side });
    if (document.hidden) tellShutOut(which, (what) => void this.showNoted(what));
    else this.askPassword(which);
  },
  askPassword(which: Account) {
    if (this.pages().pages.some((panel: Component) => panel.children[0]?.kind === 'Mail.Password')) return;
    this.push({ kind: 'Mail.Password', account: which, ...shutOut.get(which.id), onClosed: 'pageClosed' });
  },
} satisfies CodeBehind & Record<string, unknown>);
