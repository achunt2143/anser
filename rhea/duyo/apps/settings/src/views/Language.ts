import { onTimeChange, settings, timeText } from '#kit';
import { languages } from '#kit/languages.js';
import { view } from '@duyojs/duyo';

import spec from './Language.view.json';
import type { CodeBehind } from './Language.view.gen.js';

export default view(spec, {
  async create() {
    this.inherited();
    const show = () => {
      const now = new Date();
      this.$.sample.setContent(now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
      this.$.sample.setDetail(timeText(now));
    };
    show();
    this.onDestroy(onTimeChange(show));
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
