import { start, volumeButtonsFor } from '#kit';
import './fm.css';

import { fmPack } from './scale.js';
import './views/App.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendRadio();
volumeButtonsFor('content');
start({ kind: 'Fm.App' }, fmPack);
