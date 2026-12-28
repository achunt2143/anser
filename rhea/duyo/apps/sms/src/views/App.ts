import { activity, dayText, onActivity, onMessage, onShown, type Activity, type Stack } from '#kit';
import { firstOf, nameOf, sameNumber } from '#kit/contacts.js';
import { readVcards } from '#kit/vcard.js';
import { view, type Component, type ComponentDefinition } from '@duyojs/duyo';

import { allDrafts, forgetDrafts, textOf, type Draft } from '../drafts.js';
import { closeNotes, messageCame, type Note } from '../incoming.js';
import { followNames, refreshNames } from '#kit/names.js';
import { allThreads, deleteMessages, markThread, messageById, messagesOf, onMessages, type Message, type Thread } from '../store.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';
import './Conversation.js';
import './New.js';
import { peopleText, type Row } from './Row.js';

interface Asked {
  type: string;
  number?: string;
  target?: string;
  body?: string;
  url?: string;
  blobs?: Blob[];
}

/** A contact as a text, which every phone can read. */
const contactText = async (blob: Blob): Promise<string> =>
  readVcards(await blob.text())
    .map((contact) => [nameOf(contact), firstOf(contact.org), ...(contact.tel ?? []).map(({ value }) => value), ...(contact.email ?? []).map(({ value }) => value)].filter((line, at, all) => line && all.indexOf(line) === at).join('\n'))
    .join('\n\n');

/** All conversations, the latest first, and the messages that are not finished. */
export default view(spec, {
  create() {
    this.inherited();
    this.threads = [] as Thread[];
    this.drafts = [] as Draft[];
    this.marked = null as Set<string> | null;
    this.onDestroy(onMessages((what, message) => this.messageMoved(what, message)));
    this.onDestroy(followNames(() => this.show()));
    this.onDestroy(onShown((shown) => shown && this.refreshSoon()));
    onActivity<Asked>((asked) => void this.activityCame(asked));
    onMessage<Message>('sms-received', (message) => void messageCame(message, { inSight: (id) => this.inSight(id), flash: (flash) => this.tell(flash.sender, flash.body), open: (note) => void this.openNote(note) }));
    onMessage<{ clicked?: boolean; data?: Note }>('notification', ({ clicked, data }) => {
      if (clicked && data) void this.openNote(data);
      // Only woken up to hear that it was wiped away: nothing to do here.
      else if (document.hidden && !this.pages().pages.length) window.close();
    });
    void refreshNames().then(() => this.refresh());
  },

  // ---- The list
  messageMoved(what: string, message?: Message) {
    this.refreshSoon();
    for (const panel of this.pages().pages) {
      const page = panel.children[0]!;
      if (page.kind === 'Messages.Conversation') (page['messageMoved'] as (what: string, message?: Message) => void).call(page, what, message);
    }
  },
  refreshSoon() {
    clearTimeout(this.soon);
    this.soon = setTimeout(() => !this.destroyed && void this.refresh(), 60);
  },
  async refresh() {
    const [threads, drafts] = await Promise.all([allThreads(), allDrafts()]);
    if (this.destroyed) return;
    Object.assign(this, { threads, drafts });
    this.show();
  },
  show() {
    const drafts = this.drafts as Draft[];
    const marked = this.marked as Set<string> | null;
    const rows: Row[] = [
      ...(this.threads as Thread[]).map((thread): Row => {
        const draft = drafts.find(({ threadId }) => threadId === thread.id);
        return { id: `t${thread.id}`, threadId: thread.id, people: thread.participants, text: draft ? textOf(draft) : thread.body, draft: !!draft, time: Math.max(thread.timestamp, draft?.timestamp ?? 0), unread: thread.unreadCount > 0 };
      }),
      ...drafts.filter(({ threadId }) => threadId === null).map((draft): Row => ({ id: `d${draft.id}`, draftId: draft.id, people: draft.recipients ?? [], text: textOf(draft), draft: true, time: draft.timestamp })),
    ].sort((a, b) => b.time! - a.time!);
    this.rows = rows;
    const listed: Row[] = [];
    let last = '';
    for (const row of rows) {
      const heading = dayText(new Date(row.time!));
      if (heading !== last) listed.push({ id: `h${heading}`, heading });
      last = heading;
      listed.push({ ...row, marked: marked ? marked.has(row.id) : undefined });
    }
    this.$.rows.setItems(listed);
    this.$.page.setShowing(rows.length > 0);
    this.$.empty.setShowing(!rows.length);
    this.$.more.setShowing(!marked);
    this.$.write.setShowing(!marked);
    this.$.delete.setShowing(!!marked);
    this.$.all.setShowing(!!marked);
    this.$.header.setAction(marked ? 'close' : '');
    this.$.header.setContent(!marked ? 'Messages' : marked.size ? `${marked.size} selected` : 'None selected');
    if (!marked) return;
    this.$.delete.setDisabled(!marked.size);
    this.$.none.setDisabled(!marked.size);
    this.$.every.setDisabled(marked.size === rows.length);
  },
  pages(): Stack {
    return this.$.pages as unknown as Stack;
  },
  push(definition: ComponentDefinition): Component {
    const slide = !this.asked || this.pages().pages.length > 0;
    return this.pages().push(definition, this as unknown as Component, slide);
  },
  tell(title: string, content: string) {
    this.$.say.setTitle(title);
    this.$.say.setContent(content);
    this.$.say.setOpen(true);
  },
  sayClosed() {
    this.$.say.setOpen(false);
    return true;
  },

  // ---- Opening
  picked(_sender: Component, event: Record<string, unknown>) {
    const row = event['value'] as Row;
    const marked = this.marked as Set<string> | null;
    if (marked) {
      if (!marked.delete(row.id)) marked.add(row.id);
      this.show();
    } else if (row.threadId !== undefined) this.openThread(row.threadId, row.people![0]!);
    else this.write((this.drafts as Draft[]).find(({ id }) => id === row.draftId));
    return true;
  },
  openThread(threadId: number, number: string) {
    void closeNotes(threadId);
    this.push({ kind: 'Messages.Conversation', threadId, number, onClosed: 'conversationClosed', onForward: 'forwarded', onSaid: 'said' });
  },
  /** A new message, or the one that was begun. */
  write(draft?: Partial<Draft>) {
    this.push({ kind: 'Messages.New', draftId: draft?.id ?? 0, people: draft?.recipients ?? [], text: draft?.content ? textOf(draft as Draft) : '', onClosed: 'conversationClosed', onSent: 'newSent', onSaid: 'said' });
  },
  writeTapped() {
    this.write();
    return true;
  },
  forwarded(_sender: Component, event: Record<string, unknown>) {
    this.write({ content: [String(event['value'])] });
    return true;
  },
  said(_sender: Component, event: Record<string, unknown>) {
    this.$.toast.say(String(event['value']));
    this.refreshSoon();
    return true;
  },
  conversationClosed(sender: Component) {
    if (this.asked && this.pages().pages.length === 1) return (this.finish(false), true);
    this.pages().pop(sender);
    this.refreshSoon();
    return true;
  },
  /** On its way: to one person the conversation follows, to several the list. */
  newSent(sender: Component, event: Record<string, unknown>) {
    const { threadId, number, count } = event as { threadId?: number; number?: string; count?: number };
    if (this.asked) return (this.finish(true), true);
    if (threadId !== undefined && number) this.openThread(threadId, number);
    else this.$.toast.say(`Sending to ${count} people`);
    // Under the conversation that slides in, it goes unseen.
    if (threadId !== undefined) setTimeout(() => !this.destroyed && this.dropUnder(sender), 300);
    else this.pages().pop(sender);
    this.refreshSoon();
    return true;
  },
  dropUnder(page: Component) {
    const pages = this.pages().pages;
    const at = pages.findIndex((panel: Component) => panel.children[0] === page);
    if (at >= 0) pages.splice(at, 1)[0]!.destroy();
  },
  inSight(threadId: number): boolean {
    const top = this.pages().pages.at(-1)?.children[0];
    return !document.hidden && top?.kind === 'Messages.Conversation' && top['threadId'] === threadId;
  },
  async openNote({ id, threadId, number }: Note) {
    if (this.inSight(threadId)) return;
    const message = await messageById(id).catch(() => null);
    if (this.destroyed) return;
    this.pages().clear();
    if (message) this.openThread(message.threadId, number || message.sender);
    else this.tell('Messages', 'This message has already been deleted.');
  },

  // ---- What can be done with a conversation
  held(_sender: Component, event: Record<string, unknown>) {
    const row = event['value'] as Row;
    if (this.marked) return true;
    this.holding = row;
    this.$.options.setTitle(peopleText(row.people ?? []));
    this.$.options.setOptions([...(row.threadId === undefined ? [] : [{ value: row.unread ? 'read' : 'unread', label: row.unread ? 'Mark as read' : 'Mark as unread' }]), { value: 'delete', label: row.threadId === undefined ? 'Delete draft' : 'Delete thread', danger: true }]);
    this.$.options.setOpen(true);
    return true;
  },
  optionChosen(_sender: Component, event: Record<string, unknown>) {
    const row = this.holding as Row;
    if (event['value'] === 'delete') this.askToDelete([row.id]);
    else void markThread(row.threadId!, event['value'] === 'read').then(() => this.refresh());
    return true;
  },
  moreTapped() {
    this.$.actions.setOptions([{ value: 'select', label: 'Select', disabled: !(this.rows as Row[]).length }, { value: 'settings', label: 'Settings' }]);
    this.$.actions.setOpen(true);
    return true;
  },
  actionChosen(_sender: Component, event: Record<string, unknown>) {
    if (event['value'] === 'settings') void activity('configure', { target: 'device', section: 'messaging' }).catch(() => {});
    else {
      this.marked = new Set<string>();
      this.show();
    }
    return true;
  },
  chooseEnded() {
    this.marked = null;
    this.show();
    return true;
  },
  noneTapped() {
    this.marked = new Set<string>();
    this.show();
    return true;
  },
  everyTapped() {
    this.marked = new Set((this.rows as Row[]).map(({ id }) => id));
    this.show();
    return true;
  },
  deleteTapped() {
    this.askToDelete([...(this.marked as Set<string>)]);
    return true;
  },
  askToDelete(ids: string[]) {
    this.leaving = ids;
    this.$.ask.setContent(ids.length === 1 ? 'Delete selected message thread?' : `Delete ${ids.length} selected message threads?`);
    this.$.ask.setOpen(true);
  },
  async deleteConfirmed() {
    this.$.ask.setOpen(false);
    const rows = (this.rows as Row[]).filter(({ id }) => (this.leaving as string[]).includes(id));
    this.marked = null;
    for (const { threadId } of rows) {
      if (threadId === undefined) continue;
      await deleteMessages((await messagesOf(threadId)).map(({ id }) => id));
      void closeNotes(threadId);
    }
    await forgetDrafts(({ id, threadId }) => rows.some((row) => (row.threadId === undefined ? row.draftId === id : row.threadId === threadId)));
    await this.refresh();
  },

  // ---- For other apps
  async activityCame(asked: Activity<Asked>) {
    const { type, number, target, body, url, blobs } = asked.source.data;
    this.asked = asked;
    this.pages().clear();
    if (type === 'url' || blobs) return this.write({ content: [url ?? (await contactText(blobs![0]!))] });
    const to = target || number;
    if (to && !body) {
      const thread = (await allThreads()).find(({ participants }) => participants.length === 1 && sameNumber(participants[0]!, to));
      if (thread) return this.openThread(thread.id, thread.participants[0]!);
    }
    this.write({ recipients: to ? [to] : [], content: body ? [body] : [] });
  },
  finish(sent: boolean) {
    const asked = this.asked as Activity<Asked>;
    if (sent) asked.postResult(true);
    else asked.postError('ActivityCanceled');
  },
} satisfies CodeBehind & Record<string, unknown>);
