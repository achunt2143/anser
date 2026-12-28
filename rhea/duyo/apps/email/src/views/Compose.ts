import { activity, dataOf, onShown, sizeText } from '#kit';
import { allContacts, nameOf as nameOfContact, plain, type Contact } from '#kit/contacts.js';
import { view, type Component } from '@duyojs/duyo';

import type { Composer, Enclosed, Peep } from '../engine.js';
import { api } from '../mail.js';
import { isAddress, many, MOST_ATTACHED, nameOf, peepsIn, whyNotSent } from '../model.js';
import spec from './Compose.view.json';
import type { CodeBehind } from './Compose.view.gen.js';

interface Addressee {
  /** The address. */
  id: string;
  name: string;
  /** Nothing can be sent there. */
  wrong?: boolean;
}

/** How a mail begins. */
export interface Begin {
  start(begun: (composer: Composer) => void): Composer;
  title?: string;
  /** What to say as soon as it is there. */
  note?: string;
  /** What another app, or a link, wants in it. */
  mail?: { to: string; cc?: string; bcc?: string; subject?: string; body?: string };
  files?: Array<{ name: string; blob: Blob }>;
}

const FIELDS = ['to', 'cc', 'bcc'] as const;
type Field = (typeof FIELDS)[number];
const MOST_FOUND = 6;

const ENDINGS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'video/mp4': 'mp4', 'video/3gpp': '3gp', 'video/webm': 'webm', 'text/vcard': 'vcf' };
/** What an app hands over has a whole path for its name, or none. */
export const fileName = (name: string | undefined, type: string, number: number): string => {
  const last = name?.slice(name.lastIndexOf('/') + 1);
  const ending = ENDINGS[type.split(';')[0]!] ?? type.split('/')[1]?.replace(/^x-|;.*$/g, '');
  return last || `attachment${number}${ending ? `.${ending}` : ''}`;
};

/** Writing a mail. */
export default view(spec, {
  create() {
    this.inherited();
    const begin = this.begin as unknown as Begin;
    this.people = { to: [], cc: [], bcc: [] } as Record<Field, Peep[]>;
    this.contacts = [] as Contact[];
    this.$.head.setContent(begin.title ?? 'New mail');
    // The engine hands the composer over at once, but what is in it comes a moment later.
    this.composer = null as Composer | null;
    this.begun = begin.start((composer) => (this.destroyed ? composer.die() : this.fill(composer)));
    this.onDestroy(onShown((shown) => !shown && this.keep()));
    void allContacts().then(
      (all) => (this.contacts = all.filter(({ email }) => email?.length)),
      () => {},
    );
  },
  destroy() {
    // The window may be closed over it.
    this.keep();
    (this.composer as Composer | null)?.die();
    this.composer = null;
    return this.inherited();
  },
  fill(composer: Composer) {
    const { mail, files, note } = this.begin as unknown as Begin;
    this.composer = composer;
    const people = this.people as Record<Field, Peep[]>;
    for (const field of FIELDS) people[field] = [...(composer[field] ?? []), ...peepsIn(mail?.[field] ?? '', api.parseMailbox.bind(api))];
    this.$.subject.setValue(mail?.subject || composer.subject || '');
    this.$.text.setValue(`${mail?.body ?? ''}${composer.body.text}`);
    this.$.quoted.setHtml(composer.body.html ?? '');
    this.first = this.$.text.value;
    this.asked = !!(mail?.body || mail?.subject || mail?.to);
    if (composer.sendStatus?.state === 'error') this.warn(whyNotSent(composer.sendStatus));
    else if (note) this.doSaid({ value: note });
    if (people.cc.length || people.bcc.length) this.othersTapped();
    this.$.attach.setDisabled(false);
    this.drawPeople();
    this.drawAttached();
    if (files?.length) this.enclose(files.map(({ name, blob }, at) => ({ blob, name: fileName(name, blob.type, at + 1) })));
  },
  warn(words: string) {
    this.$.wrong.setContent(words);
    this.$.wrong.setShowing(!!words);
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
  touched() {
    this.dirty = true;
    return true;
  },

  // ---- Whom it is for
  drawPeople() {
    const people = this.people as Record<Field, Peep[]>;
    for (const field of FIELDS) this.$[field].setItems(people[field].map((peep): Addressee => ({ id: peep.address, name: nameOf(peep), ...(isAddress(peep.address) ? {} : { wrong: true }) })));
    this.$.send.setDisabled(!this.composer || this.sending || !FIELDS.some((field) => people[field].length || this.$[field].value.trim()));
  },
  add(field: Field, more: Peep[]) {
    const people = this.people as Record<Field, Peep[]>;
    const known = new Set(people[field].map(({ address }) => address.toLowerCase()));
    people[field] = [...people[field], ...more.filter(({ address }) => address && !known.has(address.toLowerCase()))];
    this.dirty = true;
    this.$[field].setValue('');
    this.offer(field, []);
    this.drawPeople();
  },
  fieldOf(sender: Component): Field {
    return FIELDS.find((field) => (this.$[field] as unknown as Component) === sender)!;
  },
  added(sender: Component) {
    const field: Field = this.fieldOf(sender);
    const words = this.$[field].value;
    if (words.trim()) this.add(field, peepsIn(words, api.parseMailbox.bind(api)));
    return true;
  },
  removed(sender: Component, event: Record<string, unknown>) {
    const field: Field = this.fieldOf(sender);
    const people = this.people as Record<Field, Peep[]>;
    people[field] = people[field].filter(({ address }) => address !== event['value']);
    this.dirty = true;
    this.drawPeople();
    return true;
  },
  wordsTyped(sender: Component) {
    const field: Field = this.fieldOf(sender);
    const words = plain(this.$[field].value);
    const found: Peep[] = [];
    if (words) {
      for (const contact of this.contacts as Contact[]) {
        const name = nameOfContact(contact);
        const named = plain(name).split(/\s+/).some((part) => part.startsWith(words)) || plain(name).startsWith(words);
        for (const { value } of contact.email ?? []) if (value && (named || plain(value).startsWith(words))) found.push({ name, address: value });
        if (found.length >= MOST_FOUND) break;
      }
    }
    this.offer(field, found.slice(0, MOST_FOUND));
    this.drawPeople();
    return true;
  },
  /** Under the first field, whichever is typed in: there is room for them, and the keyboard is not over them. */
  offer(field: Field, found: Peep[]) {
    this.$.found.destroyComponents();
    this.$.found.createComponents(
      found.map((peep) => ({ kind: 'Kit.Item', content: peep.name, detail: peep.address, data: { field, peep }, attributes: { 'data-offer': '' }, ontap: 'offerTapped' })),
      { owner: this as unknown as Component },
    );
  },
  offerTapped(sender: Component) {
    const { field, peep } = dataOf<{ field: Field; peep: Peep }>(sender);
    this.add(field, [peep]);
    return true;
  },
  async contactsTapped(sender: Component) {
    const field: Field = this.fieldOf(sender);
    const picked = await activity<{ name?: string | string[]; email?: string }>('pick', { type: 'webcontacts/email' }).catch(() => null);
    if (picked?.email && !this.destroyed) this.add(field, [{ name: [picked.name ?? ''].flat()[0] ?? '', address: picked.email }]);
  },
  othersTapped() {
    this.$.others.setShowing(false);
    this.$.cc.setShowing(true);
    this.$.bcc.setShowing(true);
    return true;
  },

  // ---- Attachments
  drawAttached() {
    const { attachments } = this.composer as Composer;
    this.$.attached.destroyComponents();
    this.$.attached.createComponents(
      attachments.map((file, at) => ({
        kind: 'rhea.Item',
        icon: 'attach',
        content: file.name,
        detail: sizeText(file.blob.size),
        components: [{ kind: 'Kit.HeaderButton', icon: 'close', attributes: { 'aria-label': `Remove ${file.name}` }, data: at, ontap: 'detachTapped' }],
      })),
      { owner: this as unknown as Component },
    );
  },
  async attachTapped() {
    const type = ['image/*', 'video/*', 'audio/*', 'application/*', 'text/vcard'];
    const picked = await activity<{ blob: File; name?: string }>('pick', { type, nocrop: true }).catch(() => null);
    const composer = this.composer as Composer | null;
    if (!picked?.blob || this.destroyed || !composer) return;
    this.enclose([{ blob: picked.blob, name: fileName(picked.blob.name || picked.name, picked.blob.type, composer.attachments.length + 1) }]);
  },
  enclose(files: Array<{ name: string; blob: Blob }>) {
    const composer = this.composer as Composer;
    let size = composer.attachments.reduce((sum, { blob }) => sum + blob.size, 0);
    // The engine writes each one into the draft, which has to say by then what is in it.
    this.save();
    const left = files.filter((file) => {
      if (size + file.blob.size > MOST_ATTACHED) return true;
      size += file.blob.size;
      this.saving = ((this.saving as number | undefined) ?? 0) + 1;
      composer.addAttachment(file, (error) => {
        this.saving = (this.saving as number) - 1;
        if (error && !this.destroyed) this.tell('Not attached', `“${file.name}” could not be added to this mail.`);
      });
      return false;
    });
    this.dirty = true;
    this.drawAttached();
    if (left.length) this.tell('Too large', `${left.length === 1 ? `“${left[0]!.name}” is` : `${many(left.length, 'file')} are`} too large to send. All attachments together may have ${sizeText(MOST_ATTACHED)}.`);
  },
  detachTapped(sender: Component) {
    const composer = this.composer as Composer;
    const file: Enclosed | undefined = composer.attachments[dataOf<number>(sender)];
    if (file) composer.removeAttachment(file);
    this.dirty = true;
    this.drawAttached();
    return true;
  },

  // ---- Keeping and sending
  /** Puts what is on the page into the composer. */
  save() {
    const composer = this.composer as Composer;
    const people = this.people as Record<Field, Peep[]>;
    for (const field of FIELDS) composer[field] = people[field].map(({ name, address }) => ({ name, address }));
    composer.subject = this.$.subject.value;
    composer.body.text = this.$.text.value;
  },
  /** Whether there is anything that was not there by itself. */
  worthKeeping(): boolean {
    const composer = this.composer as Composer | null;
    return !!composer && (!!this.dirty || !!this.asked || composer.hasDraft || composer.attachments.length > 0);
  },
  keep() {
    if (this.sending || this.left || !this.worthKeeping()) return;
    this.save();
    (this.composer as Composer).saveDraft();
  },
  closeTapped() {
    if (this.worthKeeping()) this.$.leave.setOpen(true);
    else this.leaveNow();
    return true;
  },
  leaveNow() {
    this.left = true;
    this.doClosed({});
  },
  leaveChosen(_sender: Component, event: Record<string, unknown>) {
    this.$.leave.setOpen(false);
    if (event['value'] === 'keep') {
      this.keep();
      this.doSaid({ value: 'Draft kept' });
    } else (this.composer as Composer).abortCompositionDeleteDraft();
    this.leaveNow();
    return true;
  },
  sendTapped() {
    const people = this.people as Record<Field, Peep[]>;
    for (const field of FIELDS) this.added(this.$[field] as unknown as Component);
    const wrong = FIELDS.flatMap((field) => people[field]).filter(({ address }) => !isAddress(address));
    if (wrong.length) this.tell('Wrong address', `${wrong.map(({ address }) => `“${address}”`).join(', ')} ${wrong.length === 1 ? 'is no mail address' : 'are no mail addresses'}.`);
    else if (this.saving) this.tell('One moment', 'An attachment is still being added.');
    else this.sendNow();
    return true;
  },
  sendNow() {
    this.save();
    this.sending = true;
    this.$.send.setDisabled(true);
    // It goes to the outbox at once; how it fares from there, the app hears by itself.
    (this.composer as Composer).finishCompositionSendMessage(() => !this.destroyed && this.doSent({}));
  },
} satisfies CodeBehind & Record<string, unknown>);
