import { start, volumeButtonsFor } from '#kit';
import './ringtones.css';

import './views/Pick.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendTones('pick');
volumeButtonsFor('ringer');
start({ kind: 'Ringtones.Pick' });
