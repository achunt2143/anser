import { onMessage } from '#kit/phone.js';

import { watchRequests } from './requests.js';

/** message.html has nothing to show: the phone opens it when another device wants to pair. */
onMessage('bluetooth-pairing-request', () => {}); // the adapter has the request itself
void watchRequests();
