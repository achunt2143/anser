import { start, volumeButtonsFor } from '#kit';
import './ringtones.css';

import './views/Share.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendTones('share');
volumeButtonsFor('ringer');
start({ kind: 'Ringtones.Share' });
