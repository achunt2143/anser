import { onTimeChange, settings, timeText } from '#kit';
import { view } from '@duyojs/duyo';

import spec from './Language.view.json';
import type { CodeBehind } from './Language.view.gen.js';

/** Made-up languages for testing translations. */
const isMadeUp = (language: string) => language.includes('-x-ps');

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
    const known = (await import('../../../../../shared/resources/languages.json')).default as Record<string, string>;
    const testing = await settings.get('devtools.pseudolocalization.enabled', false);
    if (this.destroyed) return;
    const languages = Object.entries(known).filter(([language]) => testing || !isMadeUp(language));
    this.$.language.setOptions(languages.map(([value, label]) => ({ value, label })));
    this.onDestroy(settings.watch('language.current', 'en-US', (language) => this.$.language.setValue(language)));
  },
  languageChosen() {
    void settings.set({ 'language.current': this.$.language.value });
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
