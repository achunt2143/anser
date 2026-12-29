import { start } from '#kit';
import './costcontrol.css';

import './views/Widget.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendUsage();
start({ kind: 'Usage.Widget' });
