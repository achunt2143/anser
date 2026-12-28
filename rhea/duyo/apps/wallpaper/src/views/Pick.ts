import { onActivity, type Activity } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import { WALLPAPERS } from '../wallpapers.js';
import spec from './Pick.view.json';
import type { CodeBehind } from './Pick.view.gen.js';

/** pick.html: gives another app one of the pictures that come with the phone. */
export default view(spec, {
  create() {
    this.inherited();
    this.$.list.createComponents(
      WALLPAPERS.map((src, index) => ({ kind: 'rhea.Picture', src, ratio: '9 / 14', attributes: { role: 'button', tabindex: 0, 'aria-label': `Wallpaper ${index + 1}` }, ontap: 'pictureTapped' })),
      { owner: this },
    );
    onActivity((activity) => (this.activity = activity));
  },
  closed() {
    (this.activity as Activity | undefined)?.postError('cancelled');
    return true;
  },
  async pictureTapped(sender: Component) {
    const { postResult } = (this.activity as Activity | undefined) ?? {};
    if (!postResult) return;
    this.activity = undefined; // one is enough
    const src = String(sender.get('src'));
    postResult({ type: 'image/jpeg', blob: await (await fetch(src)).blob(), name: src.split('/').pop() });
  },
} satisfies CodeBehind & Record<string, unknown>);
