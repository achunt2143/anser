import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import { card } from '#kit/mobile.js';
import spec from './About.view.json';
import type { CodeBehind } from './About.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    this.$.number.setShowing(!!card());
    this.$.number.setDetail(card()?.iccInfo?.msisdn || 'Unknown');
    void settings.get('deviceinfo.product_model', '').then((model) => this.$.model.setDetail(model || 'Unknown'));
    void settings.get('deviceinfo.software', '').then((software) => this.$.software.setDetail(software || 'Anser'));
  },
  moreTapped() {
    this.doPage({ page: 'More' });
    return true;
  },
  safetyTapped() {
    this.doPage({ page: 'Safety' });
    return true;
  },
  legalTapped() {
    this.doPage({ page: 'Legal' });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
