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
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', '#7a1f0a');
    },
    beginTapped() {
      window.close();
      return true;
    },
  } satisfies CodeBehind & Record<string, unknown>,
);
