import { view } from '@duyojs/duyo';

import spec from './Station.view.json';
import type { CodeBehind } from './Station.view.gen.js';

export default view(spec, {
  itemChanged() {
    const { frequency, playing } = this.item as { frequency: number; playing: boolean };
    this.setContent(`${frequency.toFixed(1)} MHz`);
    this.setAttributes({ 'aria-current': String(playing) });
    this.$.remove.setLabel(`Remove ${this.content}`);
  },
  removeTapped() {
    this.doRemove({ value: (this.item as { frequency: number }).frequency });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
