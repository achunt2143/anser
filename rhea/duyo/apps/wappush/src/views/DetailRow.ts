import { view } from '@duyojs/duyo';

import spec from './DetailRow.view.json';
import type { CodeBehind } from './DetailRow.view.gen.js';

export interface DetailEntry {
  id: string;
  label: string;
  value: string;
}

export default view(spec, {
  itemChanged() {
    const item = this['item'] as DetailEntry | null;
    if (!item) return;
    this.setContent(item.label);
    this.setDetail(item.value);
  },
} satisfies CodeBehind & Record<string, unknown>);
