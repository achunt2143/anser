import { start } from '#kit';
import './setup.css';

import './views/App.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendNewPhone();
start({ kind: 'Setup.App' });
