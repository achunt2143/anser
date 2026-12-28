import { view } from '@duyojs/duyo';

import type { Alert } from '../alerts.js';
import { signal } from '../signal.js';
import spec from './Alert.view.json';
import type { CodeBehind } from './Alert.view.gen.js';

/** attention.html, over everything: an alert, with its signal the first time. It stays in the tray. */
export default view(spec, {
  create() {
    this.inherited();
    const { title, body, known } = JSON.parse(decodeURIComponent(location.hash.slice(1))) as Alert;
    this.$.heading.setContent(title);
    this.$.body.setContent(body);
    if (known) return;
    void signal();
    try {
      // A tag of its own: every alert stays, whatever comes after it.
      new Notification(title, { body, tag: String(Date.now()), data: { title }, icon: '/rhea/skin/icons/settings.svg' });
    } catch (error) {
      console.error('The alert cannot be put into the tray', error);
    }
  },
  okTapped() {
    (window.opener as Window | null)?.close(); // which has nothing else to do
    window.close();
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
