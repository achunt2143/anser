import { onActivity, type Activity } from '#kit';
import { view } from '@duyojs/duyo';

import { get, save, type Bookmark } from '../bookmarks.js';
import spec from './Save.view.json';
import type { CodeBehind } from './Save.view.gen.js';

type Asked = Activity<Omit<Bookmark, 'id'>>;

/** save.html: puts a site on Home, or changes the name of one that is there. */
export default view(spec, {
  create() {
    this.inherited();
    this.$.done.setDisabled(true);
    onActivity<Omit<Bookmark, 'id'>>((activity) => void this.asked(activity));
  },
  async asked(activity: Asked) {
    this.activity = activity;
    const known = await get(activity.source.data.url).catch(() => null);
    this.site = known ?? activity.source.data;
    this.known = !!known;
    if (known) {
      this.$.header.setContent('Edit Pinned Site');
      this.$.done.setContent('Done');
    }
    this.$.address.setContent(this.site.url);
    this.$.icon.setSrc(this.site.icon ?? null);
    this.$.title.setValue(this.site.name ?? '');
    this.nameChanged();
  },
  nameChanged() {
    this.$.done.setDisabled(!this.site || !this.$.title.value.trim());
  },
  closed() {
    (this.activity as Asked | undefined)?.postError('cancelled');
    return true;
  },
  async doneTapped() {
    const { postResult, postError } = this.activity as Asked;
    this.$.done.setDisabled(true); // once is enough
    try {
      await save({ ...(this.site as Omit<Bookmark, 'id'>), name: this.$.title.value.trim() });
    } catch {
      return postError('cancelled');
    }
    this.$.toast.say(this.known ? 'Updated pinned site' : 'Added to home screen');
    // The answer closes this page, and the message with it.
    setTimeout(() => postResult(this.known ? 'updated' : 'saved'), 1500);
  },
} satisfies CodeBehind & Record<string, unknown>);
