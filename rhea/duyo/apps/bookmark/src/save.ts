import { start } from '#kit';
import './bookmark.css';

import './views/Save.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendSite('save-bookmark');
start({ kind: 'Bookmark.Save' });
