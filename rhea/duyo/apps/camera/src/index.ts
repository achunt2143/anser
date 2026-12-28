import { start, volumeButtonsFor } from '#kit';
import { mediaPack } from '#kit/media/index.js';
import './camera.css';

import { cameraPack } from './finder.js';
import './views/App.js';

if (import.meta.env.DEV) await (await import('./pretend.js')).pretendCamera();
volumeButtonsFor('content');
start({ kind: 'Camera.App', picking: location.hash === '#pick', secure: location.hash === '#secure' }, mediaPack, cameraPack);
