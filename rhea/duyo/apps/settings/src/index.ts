import { start } from '#kit';

import './settings.css';
import './views/App.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendSettings();
start({ kind: 'Settings.App' });
