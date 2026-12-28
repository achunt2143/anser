import '@duyojs/rhea/media/css';
import './media.css';

import { rheaMediaPack } from '@duyojs/rhea/media';

import './pages.js';

export * from './library.js';
export { save, share, unusedName } from './pages.js';
export type { FrameItem, ShelfItem, ShelfPart } from '@duyojs/rhea/media';

/** What Gallery, Video, Music and Camera draw themselves. An app that uses it gives it to `start()`. */
export const mediaPack = rheaMediaPack;
