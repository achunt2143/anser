import { start } from '#kit';

import './views/Pair.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendBluetooth('onpair');
start({ kind: 'Bluetooth.Pair' });
