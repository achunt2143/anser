import { start, volumeButtonsFor } from '#kit';
import { keysPack } from '#kit/calls/keys.js';
import '#kit/calls/keys.css';
import './contacts/contacts.css';
import './phone/phone.css';

import { lettersPack } from './contacts/letters.js';
import './phone/views/App.js';

if (import.meta.env.DEV) (await import('./phone/pretend.js')).pretendCalls();
volumeButtonsFor('notification');
start({ kind: 'Phone.App' }, keysPack, lettersPack);
