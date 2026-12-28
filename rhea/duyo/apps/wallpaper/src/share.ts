import { start } from '#kit';
import './wallpaper.css';

import { wallpaperPack } from './frame.js';
import './views/Share.js';

if (import.meta.env.DEV) await (await import('./pretend.js')).pretendShare();
start({ kind: 'Wallpaper.Share' }, wallpaperPack);
