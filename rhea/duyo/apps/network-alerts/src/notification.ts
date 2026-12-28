import { onMessage } from '#kit/phone.js';

import { showAgain, type Noted } from './alerts.js';

/** notification.html: the user tapped an alert in the tray. */
onMessage<Noted>('notification', showAgain);
