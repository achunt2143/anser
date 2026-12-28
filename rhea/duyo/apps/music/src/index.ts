import { start, volumeButtonsFor } from '#kit';
import { mediaPack } from '#kit/media/index.js';
import './music.css';

import { musicPack } from './parts.js';
import './views/App.js';

if (import.meta.env.DEV) await (await import('./pretend.js')).pretendSongs();
volumeButtonsFor('content');
start({ kind: 'Music.App' }, mediaPack, musicPack);
