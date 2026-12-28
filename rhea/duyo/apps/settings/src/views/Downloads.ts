import { activity, answer, dataOf, sizeText, storage } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { downloads, type Download } from '../downloads.js';
import spec from './Downloads.view.json';
import type { CodeBehind } from './Downloads.view.gen.js';

const nameOf = (download: Download) => download.path?.split('/').pop() || decodeURIComponent(download.url.split('/').pop() || download.url);

export default view(spec, {
  create() {
    this.inherited();
    this.rows = new Map<Download, Component>();
    this.onDestroy(downloads.follow((all) => this.show(all)));
  },
  show(all: Download[]) {
    this.$.empty.setShowing(!all.length);
    this.$.page.setShowing(!!all.length);
    this.$.clear.setDisabled(!all.some(({ state }) => state === 'succeeded'));
    this.$.rows.destroyComponents();
    for (const download of all) this.$.rows.createComponent({ kind: 'Kit.Item', content: nameOf(download), detail: this.stateOf(download), data: download, ontap: 'tapped' }, { owner: this as unknown as Component });
  },
  stateOf({ state, currentBytes, totalBytes }: Download): string {
    const size = totalBytes ? `${sizeText(currentBytes)} of ${sizeText(totalBytes)}` : sizeText(currentBytes);
    if (state === 'succeeded') return sizeText(totalBytes || currentBytes);
    if (state === 'downloading') return size;
    return state === 'stopped' && currentBytes ? `Paused, ${size}` : 'Download stopped';
  },
  tapped(sender: Component) {
    const download = dataOf<Download>(sender);
    this.chosen = download;
    const { state } = download;
    this.$.menu.setTitle(nameOf(download));
    this.$.menu.setOptions([
      ...(state === 'succeeded' ? [{ value: 'open', label: 'Open' }, { value: 'share', label: 'Share' }] : []),
      state === 'downloading' ? { value: 'pause', label: 'Pause' } : state !== 'succeeded' ? { value: 'resume', label: 'Try again' } : null,
      { value: 'delete', label: 'Delete', danger: true },
    ].filter((option) => !!option));
    this.$.menu.setOpen(true);
    return true;
  },
  menuChosen(_sender, event) {
    const download = this.chosen as Download;
    if (event['value'] === 'pause') void download.pause();
    else if (event['value'] === 'resume') void download.resume().catch(() => this.$.toast.say('The download cannot be continued.'));
    else if (event['value'] === 'delete') {
      this.$.ask.setContent(`“${nameOf(download)}” will be deleted from the phone.`);
      this.$.ask.setOpen(true);
    } else void this.hand(download, event['value'] as string);
    return true;
  },
  /** Gives the file to the app that opens or sends it. */
  async hand(download: Download, how: string) {
    try {
      const blob = await answer(storage('sdcard').get(download.storagePath!));
      const type = download.contentType || blob.type;
      await activity(how, how === 'open' ? { url: download.url, type, filename: blob.name, blob, allowSave: false } : { type: `${type.split('/')[0]}/*`, number: 1, blobs: [blob], filenames: [nameOf(download)], filepaths: [blob.name] });
    } catch (error) {
      const why = (error as { name?: string } | null)?.name;
      if (why === 'NO_PROVIDER') this.$.toast.say('No app can open this file.');
      else if (why === 'NotFoundError') this.$.toast.say('The file is no longer there.');
    }
  },
  deleteConfirmed() {
    this.$.ask.setOpen(false);
    void downloads.remove(this.chosen as Download);
    return true;
  },
  clearTapped() {
    void downloads.forgetDone();
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
