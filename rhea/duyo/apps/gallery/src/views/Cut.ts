import { view } from '@duyojs/duyo';

import { ALL, type Part } from '../edit.js';
import spec from './Cut.view.json';
import type { CodeBehind } from './Cut.view.gen.js';

/** The part of a picture another app gets. */
export default view(spec, {
  create() {
    this.inherited();
    const wanted = this['wanted'] as { width: number; height: number } | null;
    this.part = ALL as Part;
    this.$.crop.set('aspect', wanted ? wanted.width / wanted.height : 0);
    this.$.crop.set('cropping', true);
    this.$.crop.set('src', this['file']);
  },
  pictureReady(_sender, { value }) {
    this.$.done.setDisabled(!value);
    return true;
  },
  cropChanged(_sender, { value }) {
    this.part = value as Part;
    return true;
  },
  backTapped() {
    this.doClosed({});
    return true;
  },
  doneTapped() {
    this.$.done.setDisabled(true); // once is enough
    this.doDone({ value: this.part });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
