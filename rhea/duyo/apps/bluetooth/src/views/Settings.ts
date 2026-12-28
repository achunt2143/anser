import { view } from '@duyojs/duyo';

import './Panel.js';
import spec from './Settings.view.json';
import type { CodeBehind } from './Settings.view.gen.js';

/** settings.html: the Bluetooth part of Settings, on its own. */
export default view(spec, {
  closed() {
    window.close();
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
