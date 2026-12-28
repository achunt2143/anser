import { view } from '@duyojs/duyo';

import { followBattery } from '../battery.js';
import spec from './Battery.view.json';
import type { CodeBehind } from './Battery.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    this.onDestroy(
      followBattery(({ percent, state }) => {
        this.$.level.setValue(`${percent}%`);
        this.$.level.setDetail(state);
        this.$.bar.setValue(percent);
      }),
    );
  },
} satisfies CodeBehind & Record<string, unknown>);
