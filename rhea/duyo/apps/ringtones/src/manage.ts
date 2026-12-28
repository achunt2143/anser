import { start, volumeButtonsFor } from '#kit';
import './ringtones.css';

import './views/Manage.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendTones('manage');
volumeButtonsFor('ringer');
start({ kind: 'Ringtones.Manage' });
