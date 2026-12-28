import { onShown, type Stack } from '#kit';
import { labelOf, nameOf } from '#kit/contacts.js';
import { view, type Component } from '@duyojs/duyo';

import { allDrafts, keepDraft, textOf } from '../drafts.js';
import { closeNotes } from '../incoming.js';
import { saidOf } from '../said.js';
import { followNames, isNumber, refreshNames, whose } from '#kit/names.js';
import { people, quietly } from '#kit/people.js';
import { deleteMessages, markRead, messagesOf, segmentsOf, send, whyNot, type Message } from '../store.js';
import spec from './Conversation.view.json';
import type { CodeBehind } from './Conversation.view.gen.js';
import './Report.js';

/** `12/2`: 12 letters left in the second part. Only when a second one is near. */
export async function counterFor(text: string): Promise<string> {
  const { segments, charsAvailableInLastSegment: left } = await segmentsOf(text);
  return segments > 1 || (segments === 1 && left <= 20) ? `${left}/${segments}` : '';
}

/** What was said with one number, and the place to answer. */
export default view(spec, {
  create() {
    this.inherited();
    this.messages = [] as Message[];
    this.marked = null as Set<number> | null;
    this.onDestroy(followNames(() => this.showWho()));
    this.onDestroy(onShown((shown) => (shown ? void this.seen() : void this.keep())));
    // Whatever way it is left, what was written stays. The field itself is gone by then.
    this.text = '';
    this.onDestroy(() => void this.keep());
    this.showWho();
    void refreshNames().then(() => !this.destroyed && this.showWho());
    void this.load();
  },
  async load() {
    const [messages, drafts] = await Promise.all([messagesOf(this.threadId), allDrafts()]);
    if (this.destroyed) return;
    this.messages = messages;
    this.showMessages();
    const draft = drafts.find(({ threadId }) => threadId === this.threadId);
    if (draft && !this.$.composer.value) {
      this.$.composer.setValue(textOf(draft));
      this.typed();
    }
    await this.seen();
  },
  /** On the screen, they are read. */
  async seen() {
    if (document.hidden) return;
    const unread = (this.messages as Message[]).filter(({ delivery, read }) => delivery === 'received' && !read);
    for (const message of unread) message.read = true;
    await markRead(unread);
    closeNotes(this.threadId);
  },
  messageMoved(what: string, message?: Message) {
    if (this.destroyed) return;
    if (what === 'deleted') return void this.load();
    if (!message || message.threadId !== this.threadId) return;
    const messages = this.messages as Message[];
    const at = messages.findIndex(({ id }) => id === message.id);
    this.messages = at < 0 ? [...messages, message] : messages.map((one) => (one.id === message.id ? message : one));
    this.showMessages();
    if (what === 'received') void this.seen();
  },
  showWho() {
    const match = whose(this.number);
    const marked = this.marked as Set<number> | null;
    this.$.header.setContent(marked ? (marked.size ? `${marked.size} selected` : 'None selected') : match ? nameOf(match.contact) : this.number);
    this.$.header.setAction(marked ? 'close' : 'back');
    this.$.whose.setShowing(!!match && !marked);
    if (match) this.$.whose.setContent([labelOf(match.number.type?.[0] || 'other'), match.number.carrier, this.number].filter(Boolean).join(', '));
    this.$.call.setShowing(!marked && isNumber(this.number));
    this.$.more.setShowing(!marked);
    this.$.delete.setShowing(!!marked);
    this.$.all.setShowing(!!marked);
    // Names such as "Bank" send messages, but get none.
    this.$.composer.setShowing(!marked && isNumber(this.number));
  },
  showMessages() {
    const messages = this.messages as Message[];
    const marked = this.marked as Set<number> | null;
    this.$.talk.setSaid(messages.map(saidOf));
    this.$.talk.setChoosing(!!marked);
    this.$.talk.setChosen([...(marked ?? [])]);
    if (!marked) return;
    this.$.delete.setDisabled(!marked.size);
    this.$.none.setDisabled(!marked.size);
    this.$.every.setDisabled(marked.size === messages.length);
  },

  // ---- Writing
  typed() {
    const text = this.$.composer.value;
    this.text = text;
    this.$.composer.setReady(!!text.trim());
    void counterFor(text).then((counter) => !this.destroyed && this.$.composer.value === text && this.$.composer.setCounter(counter));
    return true;
  },
  keep() {
    return keepDraft({ threadId: this.threadId, recipients: [this.number], text: this.text });
  },
  sendTapped() {
    const text = this.$.composer.value;
    this.$.composer.setValue('');
    this.typed();
    void this.keep();
    void this.send(text);
    return true;
  },
  async send(text: string) {
    try {
      await send(this.number, text);
    } catch (error) {
      if (this.destroyed) return;
      const { title, content } = whyNot(error);
      this.$.say.setTitle(title);
      this.$.say.setContent(content);
      this.$.say.setOpen(true);
      // Not even kept: it is still there to be sent.
      const kept = (this.messages as Message[]).some(({ body, delivery }) => body === text && delivery === 'error');
      if (!kept && !this.$.composer.value) {
        this.$.composer.setValue(text);
        this.typed();
      }
    }
  },
  closeTapped() {
    if (this.marked) this.mark(null);
    else {
      if (this.$.composer.value.trim()) this.doSaid({ value: 'Message saved as draft' });
      void this.keep().then(() => this.doClosed({}));
    }
    return true;
  },

  // ---- The person
  callTapped() {
    quietly('dial', { type: 'webtelephony/number', number: this.number });
    return true;
  },
  moreTapped() {
    const match = whose(this.number);
    const person = match ? [{ value: 'view', label: 'View contact' }] : isNumber(this.number) ? [{ value: 'new', label: 'Create new contact' }, { value: 'update', label: 'Add to an existing contact' }] : [];
    this.$.actions.setTitle(match ? nameOf(match.contact) : this.number);
    this.$.actions.setOptions([...person, { value: 'select', label: 'Select messages' }]);
    this.$.actions.setOpen(true);
    return true;
  },
  actionChosen(_sender: Component, event: Record<string, unknown>) {
    const match = whose(this.number);
    if (event['value'] === 'select') this.mark(new Set());
    else if (event['value'] === 'view' && match) people.view(match.contact.id);
    else if (event['value'] === 'new') people.create({ tel: this.number });
    else void people.addTo({ tel: this.number });
    return true;
  },
  // ---- One message
  messageHeld(_sender: Component, event: Record<string, unknown>) {
    const message = (this.messages as Message[]).find(({ id }) => id === event['value'])!;
    this.held = message;
    this.$.options.setOptions([
      ...(message.delivery === 'error' ? [{ value: 'resend', label: 'Resend this message' }] : []),
      { value: 'copy', label: 'Copy text' },
      { value: 'forward', label: 'Forward' },
      { value: 'report', label: 'View message report' },
      { value: 'delete', label: 'Delete', danger: true },
    ]);
    this.$.options.setOpen(true);
    return true;
  },
  optionChosen(_sender: Component, event: Record<string, unknown>) {
    const message = this.held as Message;
    const does: Record<string, () => void> = {
      resend: () => this.$.again.setOpen(true),
      copy: () => void navigator.clipboard.writeText(message.body).then(() => this.doSaid({ value: 'Copied' }), (error: unknown) => console.warn(`Not copied: ${String(error)}`)),
      forward: () => this.doForward({ value: message.body }),
      report: () => void (this.$.pages as unknown as Stack).push({ kind: 'Messages.Report', message }, this as unknown as Component),
      delete: () => this.askToDelete([message.id]),
    };
    does[String(event['value'])]?.();
    return true;
  },
  async resend() {
    this.$.again.setOpen(false);
    const { id, body } = this.held as Message;
    // The new one comes with its own place at the end.
    await deleteMessages([id]);
    await this.send(body);
  },

  // ---- Several messages
  mark(marked: Set<number> | null) {
    this.marked = marked;
    this.showWho();
    this.showMessages();
  },
  messagePicked(_sender: Component, event: Record<string, unknown>) {
    const marked = this.marked as Set<number>;
    const id = event['value'] as number;
    if (!marked.delete(id)) marked.add(id);
    this.mark(marked);
    return true;
  },
  noneTapped() {
    this.mark(new Set());
    return true;
  },
  everyTapped() {
    this.mark(new Set((this.messages as Message[]).map(({ id }) => id)));
    return true;
  },
  deleteTapped() {
    this.askToDelete([...(this.marked as Set<number>)]);
    return true;
  },
  askToDelete(ids: number[]) {
    this.leaving = ids;
    this.$.ask.setContent(ids.length === 1 ? 'Delete selected message?' : `Delete ${ids.length} selected messages?`);
    this.$.ask.setOpen(true);
  },
  async deleteConfirmed() {
    this.$.ask.setOpen(false);
    const ids = this.leaving as number[];
    const all = ids.length === (this.messages as Message[]).length;
    await deleteMessages(ids);
    if (this.destroyed) return;
    this.mark(null);
    if (all) this.doClosed({});
    else await this.load();
  },

  // ---- Links in the text
  linkTapped(_sender: Component, event: Record<string, unknown>) {
    const link = event['value'] as { kind: string; to: string };
    if (link.kind === 'url') return (quietly('view', { type: 'url', url: link.to }), true);
    this.link = link;
    const phone = link.kind === 'phone';
    const known = phone && whose(link.to);
    this.$.links.setTitle(link.to);
    this.$.links.setOptions([
      ...(phone ? [{ value: 'call', label: 'Call' }, { value: 'message', label: 'Send message' }] : [{ value: 'mail', label: 'Send email' }]),
      ...(known ? [] : [{ value: 'new', label: 'Create new contact' }, { value: 'update', label: 'Add to an existing contact' }]),
    ]);
    this.$.links.setOpen(true);
    return true;
  },
  linkChosen(_sender: Component, event: Record<string, unknown>) {
    const { kind, to } = this.link as { kind: string; to: string };
    const params = kind === 'phone' ? { tel: to } : { email: to };
    const does: Record<string, () => void> = {
      call: () => quietly('dial', { type: 'webtelephony/number', number: to }),
      message: () => quietly('new', { type: 'websms/sms', number: to }),
      mail: () => quietly('new', { type: 'mail', URI: `mailto:${to}` }),
      new: () => quietly('new', { type: 'webcontacts/contact', params }),
      update: () => void people.addTo(params),
    };
    does[String(event['value'])]?.();
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
