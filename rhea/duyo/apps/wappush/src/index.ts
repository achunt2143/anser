import { start } from '#kit';
import './wappush.css';

import './views/App.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendWapPush();
start({ kind: 'WapPush.App' });
