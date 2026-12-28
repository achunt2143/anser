import { kind } from '@duyojs/duyo';

import { iconOf, letterOf, nameOf, type Place, type Visit } from '../places.js';
import type { Thing } from '../things.js';

/** An app or a site, as on Home. */
kind({
  name: 'Search.Thing',
  kind: 'rhea.Row',
  events: { onOpened: '' },
  components: [
    {
      name: 'button',
      kind: 'duyo.Button',
      classes: 'search-thing',
      ontap: 'tapped',
      components: [{ name: 'icon', kind: 'rhea.Picture', size: 60, bare: true }, { name: 'name', tag: 'span', classes: 'search-thing-name' }],
    },
  ],
  itemChanged() {
    const thing = this['item'] as Thing;
    this.$['name']!.setContent(thing.name);
    if (this['shown'] === thing.id) return;
    this['shown'] = thing.id;
    this.$['icon']!.set('src', null);
    void thing.icon().then((src) => !this.destroyed && this['shown'] === thing.id && this.$['icon']!.set('src', src));
  },
  tapped() {
    (this as unknown as { doOpened(event: object): void }).doOpened({ value: this['item'] });
    return true;
  },
});

/** A page that was visited. */
kind({
  name: 'Search.Place',
  kind: 'rhea.Item',
  itemChanged() {
    const place = this['item'] as Place;
    this.setContent(nameOf(place));
    this.set('detail', place.url);
    this.set('initials', letterOf(place));
    this.set('picture', iconOf(place));
  },
});

/** Words to search for. */
kind({
  name: 'Search.Words',
  kind: 'rhea.Item',
  published: { icon: 'search' },
  itemChanged() {
    this.setContent((this['item'] as { id: string }).id);
  },
});

/** The history: a page, or the day above some. */
kind({
  name: 'Search.Visit',
  kind: 'rhea.Row',
  events: { onOpened: '' },
  itemChanged() {
    const { heading, place } = this['item'] as Visit;
    if (!this.children.length) this.createComponents([place ? { name: 'page', kind: 'Search.Place', item: place, ontap: 'tapped' } : { name: 'heading', kind: 'rhea.Subheader' }], { owner: this });
    if (place) this.$['page']!.set('item', place);
    else this.$['heading']!.setContent(heading ?? '');
  },
  tapped() {
    (this as unknown as { doOpened(event: object): void }).doOpened({ value: (this['item'] as Visit).place });
    return true;
  },
});

/** A page that is opened often, as it looked. */
kind({
  name: 'Search.Site',
  kind: 'rhea.Row',
  events: { onOpened: '' },
  components: [
    {
      kind: 'duyo.Button',
      classes: 'search-site',
      ontap: 'tapped',
      components: [
        {
          name: 'look',
          kind: 'rhea.Picture',
          fill: true,
          bare: true,
          align: 'top',
          components: [{ name: 'icon', kind: 'rhea.Picture', classes: 'search-letter', size: 44, shape: 'round', components: [{ name: 'letter', tag: 'span' }] }],
        },
        { name: 'name', tag: 'span', classes: 'search-site-name' },
      ],
    },
  ],
  itemChanged() {
    const place = this['item'] as Place;
    this.$['look']!.set('src', place.screenshot || place.tile || null);
    this.$['icon']!.set('src', iconOf(place));
    this.$['letter']!.setContent(letterOf(place));
    this.$['name']!.setContent(nameOf(place));
  },
  tapped() {
    (this as unknown as { doOpened(event: object): void }).doOpened({ value: this['item'] });
    return true;
  },
});
