import { start } from '#kit';

import './views/Pick.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendDownloads();
start({ kind: 'Download.Pick' });
