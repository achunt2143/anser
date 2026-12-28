import { onActivity, type Activity } from '#kit';
import { fileName, save, type FrameItem } from '#kit/media/index.js';
import { readPicture } from '#kit/media/pictures.js';
import { view } from '@duyojs/duyo';

import spec from './Open.view.json';
import type { CodeBehind } from './Open.view.gen.js';

interface Asked {
  blob: Blob;
  filename?: string;
  allowSave?: boolean;
}

/** open.html: shows a picture of another app, and keeps it if that is allowed. */
export default view(spec, {
  create() {
    this.inherited();
    this.saved = false as string | false;
    onActivity<Asked>((activity) => void this.asked(activity));
  },
  async asked(activity: Activity<Asked>) {
    this.activity = activity;
    const { blob, filename = '', allowSave } = activity.source.data;
    this.$.header.setContent(fileName(filename) || 'Photo');
    this.$.frames.set('load', () => Promise.resolve(blob));
    try {
      const { width, height, small } = await readPicture(blob as File, 320);
      this.$.frames.set('items', [{ id: 'it', label: fileName(filename), width, height, small } satisfies FrameItem]);
      this.$.save.setShowing(!!allowSave && /\.(jpe?g|png|gif|bmp|webp)$/i.test(filename));
    } catch {
      this.photoFailed();
    }
  },
  photoFailed() {
    this.$.frames.setShowing(false);
    this.$.problem.setShowing(true);
    return true;
  },
  photoTapped() {
    this.alone = !this.alone;
    this.$.top.setAttributes({ 'data-away': this.alone ? '' : undefined } as never);
    return true;
  },
  closeTapped() {
    (this.activity as Activity | undefined)?.postResult({ saved: this.saved });
    this.activity = undefined;
    return true;
  },
  async saveTapped() {
    const { blob, filename } = (this.activity as Activity<Asked>).source.data;
    this.$.save.setShowing(false);
    try {
      this.saved = await save('pictures', filename!, blob);
      this.$.toast.say(`${fileName(filename!)} saved to Gallery.`);
    } catch (error) {
      this.$.save.setShowing(true);
      this.$.toast.say(`It is not saved. ${(error as Error).message}`);
    }
  },
} satisfies CodeBehind & Record<string, unknown>);
