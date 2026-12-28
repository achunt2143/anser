import { answer, dataStore, dayText, everythingIn, onActivity, sizeText, storage, type Activity } from '#kit';
import { kind, view } from '@duyojs/duyo';

import spec from './Pick.view.json';
import type { CodeBehind } from './Pick.view.gen.js';

/** One of the finished downloads that the system notes in `download_store`. */
interface Download {
  id: string;
  path: string;
  storagePath: string;
  contentType: string;
  totalBytes: number;
  startTime: Date | string | number;
}

const nameOf = (download: Download) => download.path.split('/').pop()!;

kind({
  name: 'Download.Row',
  kind: 'rhea.Item',
  published: { icon: 'file' },
  itemChanged() {
    const download = this['item'] as Download;
    this.setContent(nameOf(download));
    this.set('detail', `${dayText(new Date(download.startTime))} · ${sizeText(download.totalBytes)}`);
  },
});

/** pick.html: gives another app a file that was downloaded. */
export default view(spec, {
  create() {
    this.inherited();
    onActivity((activity) => void this.asked(activity));
  },
  async asked(activity: Activity) {
    this.activity = activity;
    const store = await dataStore('download_store');
    const list = store ? [...(await everythingIn<Download>(store)).values()].reverse() : [];
    this.$.list.setItems(list);
    this.$.page.setShowing(list.length > 0);
    this.$.none.setShowing(!list.length);
  },
  closed() {
    (this.activity as Activity | undefined)?.postError('cancelled');
    return true;
  },
  async rowTapped(sender) {
    const download = sender.get('item') as Download;
    try {
      const blob = await answer(storage('sdcard').get(download.storagePath));
      (this.activity as Activity).postResult({ name: nameOf(download), type: download.contentType || blob.type, blob, size: download.totalBytes, path: download.path });
    } catch {
      this.$.toast.say('This file is no longer there');
    }
  },
} satisfies CodeBehind & Record<string, unknown>);
