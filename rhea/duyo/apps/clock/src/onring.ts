import { start, volumeButtonsFor } from '#kit';
import './clock.css';

import './views/Ring.js';

if (import.meta.env.DEV) (await import('#kit/pretend.js')).pretendWhereNeeded();
volumeButtonsFor('alarm');
start({ kind: 'Clock.Ring' });
