import { activity, answer, dataOf, sizeText, storage, type FileKind, type Stack } from '#kit';
import { people, quietly } from '#kit/people.js';
import { view, type Component } from '@duyojs/duyo';

import type { Attachment, Body, Folder, Header, Peep } from '../engine.js';
import { api } from '../mail.js';
import { nameOf, readMailto } from '../model.js';
import type { Link } from '../parts.js';
import type { Begin } from './Compose.js';
import './Folders.js';
import spec from './Reader.view.json';
import type { CodeBehind } from './Reader.view.gen.js';

/** The engine does not say when nothing comes, as for a mail that was deleted from another computer. */
const LONG = 20_000;

/** Of a larger one, only what it is comes by itself. */
const LARGE = 1024 * 1024;

const iconOf = (type: string): string => (type.startsWith('image/') ? 'image' : type.startsWith('audio/') ? 'note' : type.startsWith('video/') ? 'video' : type === 'text/vcard' || type === 'text/x-vcard' ? 'person' : 'file');

const html = (body: Body): string => body.bodyReps.map(({ type, content }) => (type === 'html' ? String(content ?? '') : '')).join('');

/** One mail. */
export default view(spec, {
  create() {
    this.inherited();
    this.$.paper.setLinkify(api.utils.linkifyPlain);
    this.$.paper.setLinkifyHtml(api.utils.linkifyHTML);
    this.show(this.header as unknown as Header);
  },
  destroy() {
    clearTimeout(this.patience);
    (this.body as Body | null)?.die();
    return this.inherited();
  },
  show(header: Header) {
    (this.body as Body | null)?.die();
    this.body = null;
    this.set('header', header);
    this.starred = header.isStarred;
    this.read = true;
    const beside = this.beside as unknown as (id: string, by: number) => Header | null;
    this.$.head.setContent((this.folder as Folder | null)?.name ?? 'Mail');
    this.$.newer.setDisabled(!beside(header.id, -1));
    this.$.older.setDisabled(!beside(header.id, 1));
    this.$.top.setHeader(header);
    clearTimeout(this.patience);
    this.missing('');
    this.$.paper.setBody(null);
    this.$.paper.setOpen(false);
    this.$.pictures.setShowing(false);
    this.$.attached.destroyComponents();
    this.drawTools();
    if (!header.isRead) header.setRead(true);
    const large = header.bytesToDownloadForBodyDisplay > LARGE;
    this.$.large.setShowing(large);
    if (large) this.$.large.set('detail', `It is large: ${sizeText(header.bytesToDownloadForBodyDisplay)}`);
    else this.fetch();
  },
  fetch() {
    const header = this.header as unknown as Header;
    this.$.large.setShowing(false);
    this.$.busy.setShowing(true);
    header.getBody({ downloadBodyReps: true }, (body) => {
      // Another one may be shown by now, or none.
      if (this.destroyed || this.header !== header) return body?.die();
      this.body = body;
      if (!body) {
        this.$.busy.setShowing(false);
        this.doSaid({ value: 'This mail is not there any more.' });
        return;
      }
      body.onchange = () => !this.destroyed && this.body === body && this.draw();
      this.draw();
    });
  },
  draw() {
    const body = this.body as Body;
    const { paper } = this.$;
    const there = body.bodyRepsDownloaded;
    clearTimeout(this.patience);
    this.missing(there || navigator.onLine ? '' : 'The phone is offline, and this mail is not on it yet.');
    if (!there && navigator.onLine) this.patience = setTimeout(() => !this.destroyed && this.missing('It does not come. The server may not have this mail any more.'), LONG);
    this.$.busy.setShowing(!there && navigator.onLine);
    paper.setBody(body);
    paper.setTurn(paper.turn + 1);
    const inside = body.embeddedImageCount > 0 && !body.embeddedImagesDownloaded;
    const outside = !paper.open && html(body).includes('moz-external-image');
    this.$.pictures.setShowing(body.bodyRepsDownloaded && (inside || outside));
    this.$.pictures.set('detail', outside ? 'They come from the web, which tells the sender that you read this.' : 'They are part of this mail.');
    this.drawAttached();
  },
  missing(words: string) {
    this.$.missing.setContent(words);
    this.$.missing.setShowing(!!words);
    if (words) this.$.busy.setShowing(false);
  },
  drawAttached() {
    const body = this.body as Body;
    this.$.attached.destroyComponents();
    this.$.attached.createComponents(
      body.attachments.map((file, at) => {
        const loading = this.loading === file;
        return {
          kind: 'Kit.Item',
          icon: iconOf(file.mimetype),
          content: file.filename || `Attachment ${at + 1}`,
          detail: loading ? 'Loading…' : !file.isDownloadable ? `Too large for this phone: ${sizeText(file.sizeEstimateInBytes)}` : `${sizeText(file.sizeEstimateInBytes)}${file.isDownloaded ? '' : ' – tap to load'}`,
          disabled: loading || !file.isDownloadable,
          ontap: 'attachedTapped',
          data: at,
        };
      }),
      { owner: this as unknown as Component },
    );
  },
  picturesTapped() {
    const body = this.body as Body;
    const outside = html(body).includes('moz-external-image');
    if (!navigator.onLine) return (this.doSaid({ value: 'The phone is offline.' }), true);
    const done = () => {
      if (this.destroyed || this.body !== body) return;
      if (outside) this.$.paper.setOpen(true);
      this.draw();
    };
    this.$.pictures.setShowing(false);
    if (body.embeddedImageCount && !body.embeddedImagesDownloaded) {
      this.$.busy.setShowing(true);
      body.downloadEmbeddedImages(done);
    } else done();
    return true;
  },

  // ---- Attachments
  async attachedTapped(sender: Component) {
    const body = this.body as Body;
    const file = body.attachments[dataOf<number>(sender)]!;
    if (!file.isDownloaded) {
      if (!navigator.onLine) return void this.doSaid({ value: 'The phone is offline.' });
      this.loading = file;
      this.drawAttached();
      await new Promise<void>((done) => file.download(done, null, true));
      if (this.destroyed || this.body !== body) return;
      this.loading = null;
      this.drawAttached();
      if (!file.isDownloaded) return void this.doSaid({ value: 'This file could not be loaded.' });
    }
    await this.openFile(file);
  },
  async openFile(file: Attachment) {
    const at = file._file!;
    try {
      const blob = at instanceof Blob ? at : ((await answer(storage(at[0] as FileKind).get(at[1]))) as Blob);
      const type = !file.mimetype || file.mimetype === 'application/octet-stream' ? blob.type || 'application/octet-stream' : file.mimetype;
      await activity('open', { type, filename: at instanceof Blob ? file.filename : at[1], blob });
    } catch (error) {
      const { name } = error as { name?: string };
      if (this.destroyed) return;
      if (name === 'NO_PROVIDER') this.doSaid({ value: 'No app on this phone opens such a file. It is kept in the phone’s storage.' });
      else if (name === 'NotFoundError') this.doSaid({ value: 'This file is not on the phone any more.' });
      // Anything else is only that the other app was left again.
    }
  },

  // ---- Links and people
  linkTapped(_sender: Component, event: Record<string, unknown>) {
    const { url } = event['value'] as Link;
    if (/^mailto:/i.test(url)) this.writeTo(readMailto(url));
    else {
      this.link = url;
      this.$.browse.setContent(url);
      this.$.browse.setOpen(true);
    }
    return true;
  },
  browseConfirmed() {
    this.$.browse.setOpen(false);
    quietly('view', { type: 'url', url: this.link });
    return true;
  },
  writeTo(mail: Begin['mail']) {
    const folder = this.folder as Folder;
    this.doCompose({ value: { start: (begun) => api.beginMessageComposition(null, folder, null, begun), mail } satisfies Begin });
  },
  personTapped(_sender: Component, event: Record<string, unknown>) {
    const peep = event['value'] as Peep;
    this.peep = peep;
    this.$.person.setTitle(peep.name && peep.name !== peep.address ? `${peep.name}, ${peep.address}` : peep.address);
    this.$.person.setOptions([
      { value: 'write', label: 'New mail' },
      ...(peep.contactId ? [{ value: 'view', label: 'Show contact' }] : [{ value: 'create', label: 'Create new contact' }, { value: 'add', label: 'Add to a contact' }]),
    ]);
    this.$.person.setOpen(true);
    return true;
  },
  personChosen(_sender: Component, event: Record<string, unknown>) {
    const peep = this.peep as Peep;
    this.$.person.setOpen(false);
    const [givenName = '', ...rest] = peep.name === peep.address ? [] : peep.name.split(' ');
    if (event['value'] === 'write') this.writeTo({ to: `"${nameOf(peep).replaceAll('"', '')}" <${peep.address}>` });
    if (event['value'] === 'view') people.view(peep.contactId!);
    if (event['value'] === 'create') people.create({ email: peep.address, ...(givenName ? { givenName, lastName: rest.join(' ') } : {}) });
    if (event['value'] === 'add') void people.addTo({ email: peep.address });
    return true;
  },

  // ---- What can be done with it
  drawTools() {
    this.$.star.setIcon(this.starred ? 'star-on' : 'star');
    this.$.star.set('attributes', { 'aria-label': this.starred ? 'Remove star' : 'Add star' });
    this.$.read.setIcon(this.read ? 'mail' : 'tick');
    this.$.read.set('attributes', { 'aria-label': this.read ? 'Mark as unread' : 'Mark as read' });
  },
  starTapped() {
    this.starred = !this.starred;
    (this.header as unknown as Header).setStarred(this.starred as boolean);
    this.drawTools();
    return true;
  },
  readTapped() {
    this.read = !this.read;
    (this.header as unknown as Header).setRead(this.read as boolean);
    this.drawTools();
    return true;
  },
  deleteTapped() {
    this.$.ask.setOpen(true);
    return true;
  },
  deleteConfirmed() {
    this.$.ask.setOpen(false);
    (this.header as unknown as Header).deleteMessage();
    this.gone('Mail deleted');
    return true;
  },
  moveTapped() {
    (this.$.pages as unknown as Stack).push({ kind: 'Mail.Folders', from: this.folder, onClosed: 'folderClosed', onChosen: 'folderChosen' }, this as unknown as Component);
    return true;
  },
  folderClosed(sender: Component) {
    (this.$.pages as unknown as Stack).pop(sender);
    return true;
  },
  folderChosen(_sender: Component, event: Record<string, unknown>) {
    const to = event['value'] as Folder;
    (this.header as unknown as Header).moveMessage(to);
    this.gone(`Mail moved to ${to.name}`);
    return true;
  },
  gone(words: string) {
    this.doSaid({ value: words });
    this.doClosed({});
  },
  newerTapped() {
    this.step(-1);
    return true;
  },
  olderTapped() {
    this.step(1);
    return true;
  },
  step(by: number) {
    const to = (this.beside as unknown as (id: string, by: number) => Header | null)((this.header as unknown as Header).id, by);
    if (to) this.show(to.makeCopy());
  },
  largeTapped() {
    this.fetch();
    return true;
  },
  replyTapped() {
    const { to, cc } = this.header as unknown as Header;
    const several = (to?.length ?? 0) + (cc?.length ?? 0) > 1;
    this.$.answers.setOptions([{ value: 'sender', label: 'Reply' }, ...(several ? [{ value: 'all', label: 'Reply to all' }] : []), { value: 'forward', label: 'Forward' }]);
    this.$.answers.setOpen(true);
    return true;
  },
  answerChosen(_sender: Component, event: Record<string, unknown>) {
    const how = event['value'] as string;
    const header = this.header as unknown as Header;
    this.$.answers.setOpen(false);
    this.doCompose({
      value: {
        start: (begun) => (how === 'forward' ? header.forwardMessage('inline', begun) : header.replyToMessage(how === 'all' ? 'all' : null, begun)),
        title: how === 'forward' ? 'Forward' : 'Reply',
        // What the engine does not take along is said, not left out in silence.
        note: how === 'forward' && header.hasAttachments ? 'The attachments of this mail are not forwarded.' : '',
      } satisfies Begin,
    });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
