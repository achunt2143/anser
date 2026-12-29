import { view } from '@duyojs/duyo';

import spec from './Done.view.json';
import type { CodeBehind } from './Done.view.gen.js';

/** The end. The system goes Home when the window closes. */
export default view(
  { ...spec, published: { upgrade: false } },
  {
    create() {
      this.inherited();
      if (this.get('upgrade')) {
        this.$.title.setContent('You’re up to date');
        this.$.text.setContent('You’re ready to enjoy your updated phone.');
        this.$.safety.setShowing(false);
      }
      const bar = document.querySelector<HTMLMetaElement>('meta[name=theme-color]');
      // A colour of its own, which no band under it changes.
      if (bar) Object.assign(bar, { content: '#7a1f0a' }).dataset['own'] = 'yes';
    },
    beginTapped() {
      window.close();
      return true;
    },
  } satisfies CodeBehind & Record<string, unknown>,
);
