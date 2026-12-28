import { answer, sizeText, storage, type FileKind } from '#kit';
import { view } from '@duyojs/duyo';

import spec from './Storage.view.json';
import type { CodeBehind } from './Storage.view.gen.js';

const space = async (kind: FileKind, what: 'usedSpace' | 'freeSpace'): Promise<number> => {
  try {
    return await answer((storage(kind) as unknown as Record<string, () => never>)[what]!());
  } catch {
    return 0;
  }
};

/** What the media take, and what is left. */
export default view(spec, {
  async create() {
    this.inherited();
    const kinds = ['music', 'pictures', 'videos'] as const;
    const [free, used, ...media] = await Promise.all([space('sdcard', 'freeSpace'), space('sdcard', 'usedSpace'), ...kinds.map((kind) => space(kind, 'usedSpace'))]);
    if (this.destroyed) return;
    kinds.forEach((kind, at) => this.$[kind].setValue(sizeText(media[at]!)));
    this.$.used.setValue(sizeText(used));
    this.$.left.setValue(sizeText(free));
    this.$.total.setValue(sizeText(used + free));
    this.$.bar.setValue(used + free ? (100 * used) / (used + free) : 0);
  },
} satisfies CodeBehind & Record<string, unknown>);
