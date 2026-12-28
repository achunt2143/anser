import { onActivity, type Activity } from '#kit';
import { fileName, plainName, save } from '#kit/media/index.js';
import { tagsOf } from '#kit/media/tags.js';
import { view } from '@duyojs/duyo';

import { Player } from '../player.js';
import type { Song, Source } from '../songs.js';
import spec from './Open.view.json';
import type { CodeBehind } from './Open.view.gen.js';
import './Now.js';

interface Asked {
  blob: Blob;
  filename?: string;
  allowSave?: boolean;
}

/** open.html: plays a song of another app, and keeps it if that is allowed. */
export default view(spec, {
  create() {
    this.inherited();
    this.saved = false as string | false;
    this.song = undefined as Song | undefined;
    this.blob = undefined as Blob | undefined;
    const source: Source = { get: () => this.song as Song | undefined, file: () => Promise.resolve(this.blob as File), update: () => {} };
    this.player = new Player(source);
    (this.player as Player).onfailed = () => this.$.problem.setShowing(true);
    this.onDestroy(() => (this.player as Player).close());
    this.now = this.$.place.createComponent({ kind: 'Music.Now', library: source, player: this.player, single: true, onClosed: 'closed', onButton: 'saveTapped' } as never, { owner: this });
    onActivity<Asked>((activity) => void this.asked(activity));
  },
  async asked(activity: Activity<Asked>) {
    this.activity = activity;
    const { blob, filename = '', allowSave } = activity.source.data;
    this.blob = blob;
    const { picture, title = plainName(filename) || 'Song', ...tags } = await tagsOf(blob);
    this.song = { name: filename || 'song', kind: 'music', type: blob.type, size: blob.size, date: 0, info: { ...tags, title, ...(picture ? { cover: picture } : {}) } } satisfies Song;
    this.now.set('button', allowSave && /\.[a-z0-9]+$/i.test(filename) ? 'Save' : '');
    void (this.player as Player).play([(this.song as Song).name], (this.song as Song).name, false);
  },
  closed() {
    (this.player as Player).pause();
    (this.activity as Activity | undefined)?.postResult({ saved: this.saved });
    this.activity = undefined;
    return true;
  },
  async saveTapped() {
    const { blob, filename } = (this.activity as Activity<Asked>).source.data;
    this.now.set('button', '');
    try {
      this.saved = await save('music', filename!, blob);
      this.$.toast.say(`${fileName(filename!)} saved to Music.`);
    } catch (error) {
      this.now.set('button', 'Save');
      this.$.toast.say(`It is not saved. ${(error as Error).message}`);
    }
  },
} satisfies CodeBehind & Record<string, unknown>);
