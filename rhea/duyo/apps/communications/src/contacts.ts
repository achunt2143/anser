import { start } from '#kit';
import './contacts/contacts.css';

import { lettersPack } from './contacts/letters.js';
import './contacts/views/App.js';

if (import.meta.env.DEV) (await import('./contacts/pretend.js')).pretendPeople();
start({ kind: 'Contacts.App' }, lettersPack);
