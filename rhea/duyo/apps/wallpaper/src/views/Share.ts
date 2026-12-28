import { onActivity, settings, type Activity } from '#kit';
import { view } from '@duyojs/duyo';

import spec from './Share.view.json';
import type { CodeBehind } from './Share.view.gen.js';

type Asked = Activity<{ blobs: Blob[] }>;

/** share.html: makes a picture from another app the wallpaper. */
export default view(spec, {
  create() {
    this.inherited();
    onActivity<{ blobs: Blob[] }>((activity) => {
      this.activity = activity;
      this.$.frame.set('src', activity.source.data.blobs[0]);
    });
  },
  pictureReady(_sender, event) {
    this.cut = event['value'] as (() => Promise<Blob>) | null;
    if (this.cut) this.$.use.setDisabled(false);
    else (this.activity as Asked).postError('Could not set wallpaper');
    return true;
  },
  cancelTapped() {
    (this.activity as Asked | undefined)?.postError('cancelled');
    return true;
  },
  async setTapped() {
    this.$.use.setDisabled(true);
    const { postResult, postError } = this.activity as Asked;
    try {
      await settings.set({ 'wallpaper.image': await this.cut() });
      postResult('shared');
    } catch (error) {
      postError(`could not set wallpaper: ${String(error)}`);
    }
  },
} satisfies CodeBehind & Record<string, unknown>);
