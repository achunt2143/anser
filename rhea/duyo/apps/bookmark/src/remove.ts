import { start } from '#kit';
import './bookmark.css';

import './views/Remove.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendSite('remove-bookmark');
start({ kind: 'Bookmark.Remove' });
