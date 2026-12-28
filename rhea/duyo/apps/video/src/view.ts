import { start, volumeButtonsFor } from '#kit';
import { mediaPack } from '#kit/media/index.js';
import './video.css';

import './views/View.js';

if (import.meta.env.DEV) await (await import('./pretend.js')).pretendView();
volumeButtonsFor('content');
start({ kind: 'Video.View' }, mediaPack);
