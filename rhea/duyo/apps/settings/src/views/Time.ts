import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import '#kit/views/Clock.js';
import '#kit/views/Zone.js';
import spec from './Time.view.json';
import type { CodeBehind } from './Time.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(settings.watch('time.clock.automatic-update.enabled', true, (auto) => {
      this.$.clock.setFixed(auto);
      void settings.set({ 'time.timezone.automatic-update.enabled': auto });
    }));
    this.onDestroy(settings.watch<boolean | null>('locale.hour12', null, (kept) => this.$.format.setValue(kept === null ? 'auto' : kept ? '12' : '24')));
  },
  formatChosen() {
    const format = this.$.format.value;
    void settings.set({ 'locale.hour12': format === 'auto' ? null : format === '12' });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
