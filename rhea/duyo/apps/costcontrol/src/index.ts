import { start, volumeButtonsFor } from '#kit';
import './costcontrol.css';

import { usagePack } from './chart.js';
import './views/App.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendUsage();
try {
  volumeButtonsFor('notification');
} catch {
  // No audio channel manager in a plain desktop browser.
}
start({ kind: 'Usage.App' }, usagePack);
