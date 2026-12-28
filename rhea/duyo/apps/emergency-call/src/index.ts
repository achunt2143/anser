import { start, volumeButtonsFor } from '#kit';
import '@duyojs/rhea/phone/css';
import { rheaPhonePack } from '@duyojs/rhea/phone';
import '#kit/calls/keys.css';

import './views/App.js';

if (import.meta.env.DEV) (await import('#kit/pretend.js')).pretendWhereNeeded();
volumeButtonsFor('notification');
start({ kind: 'Emergency.App' }, rheaPhonePack);
