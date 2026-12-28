import { settings, start } from '#kit';
import './search.css';

import './views/Start.js';

if (import.meta.env.DEV) (await import('./pretend.js')).pretendWeb();
// The system opens a private window with private=1, and an ordinary one with private=0 where private ones are the rule.
const asked = new URLSearchParams(location.search).get('private');
const hidden = (await settings.get('browser.private.default', false)) ? asked !== '0' : asked === '1';
start({ kind: 'Search.Start', hidden });
