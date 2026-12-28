import { start, volumeButtonsFor } from '#kit';
import { toPack } from '#kit/to.js';
import './email.css';

import { mailPack } from './parts.js';
import './views/App.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendMail();
volumeButtonsFor('notification');
start({ kind: 'Mail.App' }, mailPack, toPack);
