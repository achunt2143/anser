import { start, volumeButtonsFor } from '#kit';
import './calendar.css';

import { calendarPack } from './parts.js';
import './views/App.js';

if (import.meta.env.DEV) await (await import('./pretend.js')).pretendCalendar();
volumeButtonsFor('notification');
start({ kind: 'Calendar.App' }, calendarPack);
