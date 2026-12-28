import { start } from '#kit';
import './attention.css';

import './views/Alert.js';

if (import.meta.env.DEV) {
  (await import('#kit/pretend.js')).pretendWhereNeeded();
  location.hash ||= encodeURIComponent(JSON.stringify({ title: 'Emergency Alert', body: 'Flash flood warning in this area until 9:30 PM. Move to higher ground now.' }));
}
start({ kind: 'Alerts.Alert' });
