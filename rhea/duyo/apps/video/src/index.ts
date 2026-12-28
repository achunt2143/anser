import { start, volumeButtonsFor } from '#kit';
import { mediaPack } from '#kit/media/index.js';
import './video.css';

import './views/App.js';

if (import.meta.env.DEV) await (await import('./pretend.js')).pretendFilms();
volumeButtonsFor('content');
start({ kind: 'Video.App', picking: location.hash === '#pick' }, mediaPack);
