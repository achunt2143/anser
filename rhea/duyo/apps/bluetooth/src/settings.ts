import { start } from '#kit';

import './views/Settings.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendBluetooth('settings');
start({ kind: 'Bluetooth.Settings' });
