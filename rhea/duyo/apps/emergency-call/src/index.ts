import { start, volumeButtonsFor } from '#kit';
import { keysPack } from '#kit/calls/keys.js';
import '#kit/calls/keys.css';

import './views/App.js';

if (import.meta.env.DEV) (await import('#kit/pretend.js')).pretendWhereNeeded();
volumeButtonsFor('notification');
start({ kind: 'Emergency.App' }, keysPack);
