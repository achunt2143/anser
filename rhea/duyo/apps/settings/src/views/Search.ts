import { settings } from '#kit';
import { view } from '@duyojs/duyo';

import spec from './Search.view.json';
import type { CodeBehind } from './Search.view.gen.js';

interface Known {
  defaultEngine?: string;
  providers?: Record<string, { title: string }>;
}

/** The search engines are those the Search app has found for this country. */
export default view(spec, {
  create() {
    this.inherited();
    void settings.get<Known>('search.cache', {}).then(async ({ providers = {}, defaultEngine }) => {
      const engine = await settings.get('search.provider', defaultEngine ?? '');
      if (this.destroyed) return;
      this.$.engine.setOptions(Object.entries(providers).map(([value, { title }]) => ({ value, label: title })));
      this.$.engine.setValue(engine);
    });
  },
  engineChosen() {
    void settings.set({ 'search.provider': this.$.engine.value });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
