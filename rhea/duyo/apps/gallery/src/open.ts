import { start } from '#kit';
import { mediaPack } from '#kit/media/index.js';
import './gallery.css';

import './views/Open.js';

if (import.meta.env.DEV) await (await import('./pretend.js')).pretendOpen();
start({ kind: 'Gallery.Open' }, mediaPack);
