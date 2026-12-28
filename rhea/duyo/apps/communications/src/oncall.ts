import { start, volumeButtonsFor } from '#kit';
import '@duyojs/rhea/phone/css';
import { rheaPhonePack } from '@duyojs/rhea/phone';
import '#kit/calls/keys.css';
import './phone/phone.css';

import { callsPack } from './phone/parts.js';
import './phone/views/Calls.js';

if (import.meta.env.DEV) (await import('./phone/pretend.js')).pretendCalls();
volumeButtonsFor('telephony');
start({ kind: 'Phone.Calls' }, rheaPhonePack, callsPack);
