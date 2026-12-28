import { settings } from '#kit';
import { languages } from '#kit/languages.js';
import { view } from '@duyojs/duyo';

import spec from './Hello.view.json';
import type { CodeBehind } from './Hello.view.gen.js';

export default view(spec, {
  async create() {
    this.inherited();
    const all = await languages();
    if (this.destroyed) return;
    this.$.language.setOptions(all);
    this.onDestroy(settings.watch('language.current', 'en-US', (language) => this.$.language.setValue(language)));
  },
  languageChosen() {
    void settings.set({ 'language.current': this.$.language.value });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
