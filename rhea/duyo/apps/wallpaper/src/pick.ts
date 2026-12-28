import { start } from '#kit';
import './wallpaper.css';

import './views/Pick.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendPick();
start({ kind: 'Wallpaper.Pick' });
