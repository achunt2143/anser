import { start } from '#kit';
import './search.css';

import './views/Results.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendWeb();
start({ kind: 'Search.Results' });
