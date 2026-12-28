import { onActivity, type Activity } from '#kit';
import { view } from '@duyojs/duyo';

import { get, remove } from '../bookmarks.js';
import spec from './Remove.view.json';
import type { CodeBehind } from './Remove.view.gen.js';

type Asked = Activity<{ url: string }>;

/** remove.html: asks before it takes a site off Home. */
export default view(spec, {
  create() {
    this.inherited();
    onActivity<{ url: string }>((activity) => void this.asked(activity));
  },
  async asked(activity: Asked) {
    this.activity = activity;
    const site = await get(activity.source.data.url).catch(() => null);
    if (!site) return activity.postError('bookmark does not exist');
    this.$.ask.setTitle(`Remove ${site.name}`);
    this.$.ask.setContent(`Remove ${site.name} from system?`);
    this.$.ask.setOpen(true);
  },
  confirmed() {
    const { source, postResult, postError } = this.activity as Asked;
    remove(source.data.url).then(
      () => postResult('removed'),
      () => postError('cancelled'),
    );
    return true;
  },
  cancelled() {
    (this.activity as Asked).postError('cancelled');
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
