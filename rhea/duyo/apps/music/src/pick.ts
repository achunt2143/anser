import { start, volumeButtonsFor } from '#kit';
import { mediaPack } from '#kit/media/index.js';
import './music.css';

import { musicPack } from './parts.js';
import './views/Pick.js';

if (import.meta.env.DEV) await (await import('./pretend.js')).pretendPick();
volumeButtonsFor('content');
start({ kind: 'Music.Pick' }, mediaPack, musicPack);
