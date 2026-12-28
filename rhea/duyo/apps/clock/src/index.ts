import { start, volumeButtonsFor } from '#kit';
import './clock.css';

import { clockPack } from './parts.js';
import './views/App.js';

if (import.meta.env.DEV) (await import('#kit/pretend.js')).pretendWhereNeeded();
volumeButtonsFor('alarm');
start({ kind: 'Clock.App' }, clockPack);
