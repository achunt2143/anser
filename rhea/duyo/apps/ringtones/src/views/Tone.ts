import { kind } from '@duyojs/duyo';

import type { Section, Tone } from '../tones.js';

/** What a list of tones is drawn from: titles of sections and tones, one after the other. */
export interface Row {
  id: string;
  title?: string;
  tone?: Tone;
  playing?: boolean;
  chosen?: boolean;
}

export const rows = (sections: Section[], playing: string | null, chosen = ''): Row[] =>
  sections.flatMap(({ title, tones }) => [{ id: title, title }, ...tones.map((tone) => ({ id: tone.id, tone, playing: playing === tone.id, chosen: chosen === tone.id }))]);

/** One of them. `more` gives it a button for what else can be done with it; without, a tick shows the one in use. */
kind({
  name: 'Ringtones.Row',
  kind: 'rhea.Row',
  published: { more: false },
  events: { onChoose: '', onMore: '' },
  itemChanged() {
    const { title, tone, playing, chosen } = this['item'] as Row;
    // Rows are kept by their id, so a row is always the same kind of thing.
    if (!this.children.length) {
      this.createComponents(
        title
          ? [{ kind: 'rhea.Subheader', content: title }]
          : [
              {
                name: 'tone',
                kind: 'rhea.Item',
                classes: 'tone',
                ontap: 'toneTapped',
                components: [this['more'] ? { kind: 'rhea.RoundButton', icon: 'more', size: 'small', tone: 'bare', label: `More about ${tone!.name}`, ontap: 'moreTapped' } : { name: 'tick', kind: 'rhea.Icon', icon: 'tick' }],
              },
            ],
        { owner: this },
      );
    }
    if (!tone) return;
    const { tone: line, tick } = this.$ as unknown as Record<string, import('@duyojs/duyo').Component & { setCurrent(value: boolean): void }>;
    line!.setContent(tone.name);
    line!.set('detail', tone.detail ?? '');
    line!.setCurrent(!!playing);
    line!.set('attributes', { 'data-playing': String(!!playing), ...(tick ? { role: 'radio', 'aria-checked': String(!!chosen) } : { 'aria-pressed': String(!!playing) }) });
    tick?.setShowing(!!chosen);
  },
  toneTapped() {
    (this as unknown as { doChoose(event: object): void }).doChoose({ value: (this['item'] as Row).tone });
    return true;
  },
  moreTapped() {
    (this as unknown as { doMore(event: object): void }).doMore({ value: (this['item'] as Row).tone });
    return true;
  },
});
