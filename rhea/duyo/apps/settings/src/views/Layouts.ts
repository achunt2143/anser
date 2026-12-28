import { view, type Component } from '@duyojs/duyo';

import { enable, layouts, missingWithout, type Layout } from '../keyboards.js';
import spec from './Layouts.view.json';
import type { CodeBehind } from './Layouts.view.gen.js';

const NAMES: Record<string, string> = { text: 'letters', number: 'digits' };

export default view(spec, {
  async create() {
    this.inherited();
    const all = await layouts();
    if (this.destroyed) return;
    this.all = all;
    const apps = [...new Set(all.map(({ app }) => app))];
    for (const app of apps) {
      this.$.rows.createComponent({ kind: 'rhea.Subheader', content: app.manifest.name });
      for (const layout of all.filter((one) => one.app === app)) {
        this.$.rows.createComponent({ kind: 'Kit.Checkbox', content: layout.name, checked: layout.enabled, data: layout, onChange: 'chosen' }, { owner: this as unknown as Component });
      }
    }
  },
  chosen(sender: Component) {
    const layout = sender['data'] as Layout;
    const on = !!sender.get('checked');
    const missing = on ? undefined : missingWithout(this.all as Layout[], layout);
    if (missing) {
      sender.set('checked', true);
      this.$.toast.say(`One keyboard with ${NAMES[missing]} has to stay.`);
    } else {
      layout.enabled = on;
      void enable(layout, on);
    }
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
