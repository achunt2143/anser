import { dataOf } from '#kit';
import { view, type Component } from '@duyojs/duyo';

import type { InstalledApp } from '../device.js';
import { followLayouts, layouts } from '../keyboards.js';
import spec from './Keyboards.view.json';
import type { CodeBehind } from './Keyboards.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(followLayouts(() => void this.show()));
  },
  async show() {
    const all = await layouts();
    if (this.destroyed) return;
    const { rows } = this.$;
    const apps = [...new Set(all.map(({ app }) => app))];
    rows.destroyComponents();
    rows.createComponents(
      [
        { kind: 'rhea.Subheader', content: 'Keyboard Settings' },
        ...apps.map((app) => ({ kind: 'Kit.Item', content: app.manifest.name, chevron: true, data: app, ontap: 'appTapped' })),
        { kind: 'rhea.Subheader', content: 'Selected Keyboards' },
        ...all.filter(({ enabled }) => enabled).map(({ name, app }) => ({ kind: 'rhea.Item', content: name, detail: app.manifest.name, attributes: { role: 'listitem' } })),
      ],
      { owner: this as unknown as Component },
    );
  },
  appTapped(sender: Component) {
    dataOf<InstalledApp>(sender).launch();
    return true;
  },
  selectTapped() {
    this.doPage({ page: 'Layouts' });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
