import { view } from '@duyojs/duyo';

import type { ChartModel } from '../chart.js';
import type { AppUsageEntry } from '../service.js';
import spec from './AppDetail.view.json';
import type { CodeBehind } from './AppDetail.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    const entry = this['entry'] as AppUsageEntry | null;
    this.$.header.setContent(entry?.name ?? 'App Usage');
    this.$.graphic.set('model', this['chart'] as ChartModel | null);
    this.$.info.setContent(this['summary'] as string);
  },
  backTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
