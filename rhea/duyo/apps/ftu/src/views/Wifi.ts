import { settings } from '#kit';
import '#kit/views/Networks.js';
import { view } from '@duyojs/duyo';

import spec from './Wifi.view.json';
import type { CodeBehind } from './Wifi.view.gen.js';

export default view(spec, {
  create() {
    this.inherited();
    void settings.set({ 'wifi.enabled': true });
  },
  hiddenTapped() {
    (this.$.networks as unknown as { joinHidden(): void }).joinHidden();
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
