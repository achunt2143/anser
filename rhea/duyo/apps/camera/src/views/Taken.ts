import { fileName, share, type FrameItem } from '#kit/media/index.js';
import { view } from '@duyojs/duyo';

import { fileOf, type Taken } from '../taken.js';
import spec from './Taken.view.json';
import type { CodeBehind } from './Taken.view.gen.js';

/** What was taken, the newest first. When another app waits for a photo, this one is asked about. */
export default view(spec, {
  create() {
    this.inherited();
    this.$.frames.set('load', (name: string) => fileOf((this['items'] as Taken[]).find((one) => one.name === name)!));
    this.$.tools.setShowing(!this['asked']);
    this.$.top.setShowing(!this['asked']);
    this.$.choice.setShowing(!!this['asked']);
    // Whoever opened the camera over the lock screen sees no other photos, and sends none.
    for (const part of [this.$.share, this.$.gallery]) part.setShowing(!this['secure']);
    this.itemsChanged();
  },
  list(): Taken[] {
    return this['items'] as Taken[];
  },
  now(): Taken {
    return this.list()[Math.min(this.$.frames.get('index') as number, this.list().length - 1)]!;
  },
  itemsChanged() {
    if (!this.$.frames) return;
    if (!this.list().length) return void this.doClosed({});
    this.$.frames.set('index', Math.min(this.$.frames.get('index') as number, this.list().length - 1));
    this.$.frames.set('items', (this['items'] as Taken[]).map(({ name, kind, width, height, small }): FrameItem => ({ id: name, label: fileName(name), width, height, small, video: kind === 'videos' })));
    this.titled();
  },
  titled() {
    const { length } = this.list();
    this.$.header.setContent(length > 1 ? `${(this.$.frames.get('index') as number) + 1}/${length}` : '');
  },
  frameChanged() {
    this.titled();
    return true;
  },
  photoTapped() {
    if (this['asked']) return true;
    this.alone = !this.alone;
    for (const part of [this.$.top, this.$.bottom]) part.setAttributes({ 'data-away': this.alone ? '' : undefined } as never);
    return true;
  },
  playTapped() {
    this.doPlay({ value: this.now() });
    return true;
  },
  async shareTapped() {
    const now = this.now();
    await share([await fileOf(now)], [now.name]);
  },
  galleryTapped() {
    this.doGallery({});
    return true;
  },
  deleteTapped() {
    this.$.sure.set('title', this.now().kind === 'videos' ? 'Delete video?' : 'Delete photo?');
    this.$.sure.set('open', true);
    return true;
  },
  deleteConfirmed() {
    this.doDelete({ value: this.now() });
    return true;
  },
  selectTapped() {
    this.doChosen({ value: this.now() });
    return true;
  },
  backTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
