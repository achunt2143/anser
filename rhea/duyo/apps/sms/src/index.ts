import '@duyojs/rhea/talk/css';
import { rheaTalkPack } from '@duyojs/rhea/talk';
import { start } from '#kit';
import './sms.css';

import './views/App.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendMessages();
start({ kind: 'Messages.App' }, rheaTalkPack);
