import { onMessage } from '#kit/phone.js';

import { heard, type Broadcast } from './alerts.js';

/** index.html has nothing to show: the phone opens it with a message from the network. */
onMessage<Broadcast>('cellbroadcast-received', (message) => void heard(message));
