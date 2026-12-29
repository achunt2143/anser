import { view } from '@duyojs/duyo';

import spec from './ApnRow.view.json';
import type { CodeBehind } from './ApnRow.view.gen.js';

export interface ApnRowItem {
  id: number;
  carrier: string;
  detail: string;
}

export default view(spec, {
  itemChanged() {
    const item = this['item'] as ApnRowItem | null;
    if (!item) return;
    this.setContent(item.carrier);
    this.setDetail(item.detail);
  },
} satisfies CodeBehind & Record<string, unknown>);
