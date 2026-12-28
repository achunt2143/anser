import '@duyojs/rhea/calendar/css';
import { rheaCalendarPack } from '@duyojs/rhea/calendar';
import { start, volumeButtonsFor } from '#kit';
import './calendar.css';

import { todayPack } from './today.js';
import './views/App.js';

if (import.meta.env.DEV) await (await import('./pretend.js')).pretendCalendar();
volumeButtonsFor('notification');
start({ kind: 'Calendar.App' }, rheaCalendarPack, todayPack);
