import { start } from '#kit';

import './views/Transfer.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendBluetooth('transfer');
start({ kind: 'Bluetooth.Transfer' });
