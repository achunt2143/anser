import { view } from '@duyojs/duyo';

import { sizeLabel, sizeName, type Lens, type Options } from '../lens.js';
import spec from './Options.view.json';
import type { CodeBehind } from './Options.view.gen.js';

/** How photos and videos are taken. What this camera cannot do is not there. */
export default view(spec, {
  create() {
    this.inherited();
    const lens = this['lens'] as Lens;
    this.$.size.set('options', lens.sizes.map((size) => ({ value: sizeName(size), label: sizeLabel(size), detail: `${size.width} × ${size.height}` })));
    this.$.size.set('value', lens.size ? sizeName(lens.size) : '');
    this.$.size.setShowing(lens.sizes.length > 1);
    this.$.profile.set('options', lens.profiles.map((name) => ({ value: name, label: name })));
    this.$.profile.set('value', lens.profile ?? '');
    this.$.profile.setShowing(lens.profiles.length > 1);
    this.$.timer.set('value', lens.options.timer);
    this.$.hdr.set('value', lens.options.hdr);
    this.$.hdr.setShowing(lens.hasHdr);
    this.$.grid.set('value', lens.options.grid);
  },
  choose(change: Partial<Options>) {
    this.doChosen({ value: change });
    return true;
  },
  timerChosen(_sender, { value }) {
    return this.choose({ timer: value as number });
  },
  sizeChosen(_sender, { value }) {
    const { options, facing } = this['lens'] as Lens;
    return this.choose({ size: { ...options.size, [facing]: value as string } });
  },
  profileChosen(_sender, { value }) {
    const { options, facing } = this['lens'] as Lens;
    return this.choose({ profile: { ...options.profile, [facing]: value as string } });
  },
  hdrChanged(_sender, { value }) {
    return this.choose({ hdr: value as boolean });
  },
  gridChanged(_sender, { value }) {
    return this.choose({ grid: value as boolean });
  },
} satisfies CodeBehind & Record<string, unknown>);
