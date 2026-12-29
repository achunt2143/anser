import { view } from '@duyojs/duyo';

import { formatBytes } from '../format.js';
import type { AppUsageEntry } from '../service.js';
import spec from './AppUsageRow.view.json';
import type { CodeBehind } from './AppUsageRow.view.gen.js';

export default view(spec, {
  itemChanged() {
    const item = this['item'] as AppUsageEntry | null;
    if (!item) return;
    this.setContent(item.name);
    this.setValue(formatBytes(item.total));
    this.setChevron(!item.isSystem);
    this.setAppIcon(item.appIcon ?? '');
    this.setPicture(item.appIcon ? null : item.icon || null);
    this.setInitials(item.appIcon || item.icon ? '' : item.initials);
    this.$.bar.setLabel(`${item.name} mobile usage`);
    this.$.bar.setValue(Math.round(item.percent));
  },
} satisfies CodeBehind & Record<string, unknown>);
