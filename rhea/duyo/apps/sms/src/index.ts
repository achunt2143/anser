import { start } from '#kit';
import { toPack } from '#kit/to.js';
import './sms.css';

import { talkPack } from './talk.js';
import './views/App.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendMessages();
start({ kind: 'Messages.App' }, talkPack, toPack);
