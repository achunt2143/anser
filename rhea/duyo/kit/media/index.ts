import './media.css';

import { adapt, createPack } from '@duyojs/duyo/react';

import { Film } from './film.js';
import { Frames } from './frames.js';
import { Shelf } from './shelf.js';

import './pages.js';

export * from './library.js';
export { save, share, unusedName } from './pages.js';
export type { ShelfItem, ShelfPart } from './shelf.js';
export type { FrameItem } from './frames.js';

/** What Gallery, Video, Music and Camera draw themselves. An app that uses it gives it to `start()`. */
export const mediaPack = createPack('kit-media', [
  adapt({
    name: 'Kit.Shelf',
    component: Shelf,
    published: { parts: [], columns: 0, shape: { default: 'square', allowed: ['square', 'wide', 'round'] }, choosing: false },
    events: { onChoose: '', onHold: '' },
    props: (node) => ({
      parts: node.parts,
      columns: node.columns,
      shape: node.shape,
      choosing: node.choosing,
      onChoose: (value: string) => node.doChoose({ value }),
      onHold: (value: string) => node.doHold({ value }),
    }),
  }),
  adapt({
    name: 'Kit.Frames',
    component: Frames,
    published: { items: [], index: 0, load: null },
    events: { onChange: '', onTap: '', onPlay: '', onFailed: '' },
    props: (node) => ({
      items: node.items,
      index: node.index,
      load: (id: string) => (node.load ? node.load(id) : Promise.reject(new Error('Nothing to load'))),
      onChange: (value: number) => {
        node.setIndex(value);
        node.doChange({ value });
      },
      onTap: () => node.doTap({}),
      onPlay: (value: string) => node.doPlay({ value }),
      onFailed: (value: string) => node.doFailed({ value }),
    }),
  }),
  adapt({
    name: 'Kit.Film',
    component: Film,
    published: { src: null, label: '', from: 0, captions: null, autoplay: true },
    events: { onChrome: '', onLeft: '', onEnded: '', onFailed: '' },
    props: (node) => ({
      src: node.src,
      label: node.label,
      from: node.from,
      captions: node.captions,
      autoplay: node.autoplay,
      onChrome: (value: boolean) => node.doChrome({ value }),
      onLeft: (value: number) => node.doLeft({ value }),
      onEnded: () => node.doEnded({}),
      onFailed: (value: string) => node.doFailed({ value }),
    }),
  }),
]);
