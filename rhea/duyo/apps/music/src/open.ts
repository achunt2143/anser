import { start, volumeButtonsFor } from '#kit';
import { mediaPack } from '#kit/media/index.js';
import './music.css';

import { musicPack } from './parts.js';
import './views/Open.js';

if (import.meta.env.DEV) await (await import('./pretend.js')).pretendOpen();
volumeButtonsFor('content');
start({ kind: 'Music.Open' }, mediaPack, musicPack);
