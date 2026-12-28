import { onActivity, type Activity } from '#kit';
import { fileName, plainName, save } from '#kit/media/index.js';
import { view } from '@duyojs/duyo';

import spec from './View.view.json';
import type { CodeBehind } from './View.view.gen.js';

interface Asked {
  blob?: Blob;
  url?: string;
  filename?: string;
  title?: string;
  allowSave?: boolean;
}

/** view.html: plays a video of another app, or one of the web, and keeps it if that is allowed. */
export default view(spec, {
  create() {
    this.inherited();
    this.saved = false as string | false;
    onActivity<Asked>((activity) => {
      this.activity = activity;
      const { blob, url, filename = '', title, allowSave } = activity.source.data;
      const player = this.$.player;
      player.set('label', title || plainName(filename) || (url ? plainName(url.replace(/[?#].*$/, '')) : 'Video'));
      player.set('button', blob && allowSave && /\.[a-z0-9]+$/i.test(filename) ? 'Save' : '');
      player.set('src', blob ?? url ?? null);
    });
  },
  closed() {
    (this.activity as Activity | undefined)?.postResult({ saved: this.saved });
    this.activity = undefined;
    return true;
  },
  async saveTapped() {
    const { blob, filename } = (this.activity as Activity<Asked>).source.data;
    this.$.player.set('button', '');
    try {
      this.saved = await save('videos', filename!, blob!);
      this.$.toast.say(`${fileName(filename!)} saved to Video.`);
    } catch (error) {
      this.$.player.set('button', 'Save');
      this.$.toast.say(`It is not saved. ${(error as Error).message}`);
    }
  },
} satisfies CodeBehind & Record<string, unknown>);
