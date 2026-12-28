import { pretendWhereNeeded } from '#kit/pretend.js';

import { addDays, dayOf, HOUR, keptDay, LOCAL, MORNING, type Calendar, type Event } from './model.js';
import * as store from './store.js';

const event = (id: string, calendarId: string, start: number, hours: number, title: string, more: Partial<Event> = {}): Event => ({ id, calendarId, title, place: '', notes: '', allDay: false, start, end: start + hours * HOUR, reminders: [], ics: '', url: '', etag: '', repeats: false, ...more });

const weekly = (start: Date): string => {
  const two = (number: number) => String(number).padStart(2, '0');
  const day = `${start.getFullYear()}${two(start.getMonth() + 1)}${two(start.getDate())}`;
  return ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:choir', 'SUMMARY:Choir', 'LOCATION:Town hall', `DTSTART:${day}T190000`, `DTEND:${day}T203000`, 'RRULE:FREQ=WEEKLY', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT30M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
};

/** A few weeks of somebody's life, around `now`. */
export function pretendEvents(now = new Date()): { calendars: Calendar[]; events: Event[] } {
  const today = dayOf(now);
  const at = (days: number, hour: number, minute = 0) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, hour, minute).getTime();
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const whole = (days: number, length: number) => ({ allDay: true, start: keptDay(addDays(today, days)), end: keptDay(addDays(today, days + length)) });
  return {
    calendars: [
      { id: 'family', accountId: 'pretend', name: 'Family', colour: '#00aacc', shown: true, writable: true, url: 'https://calendar.example/family/', tag: '' },
      { id: 'holidays', accountId: 'pretend', name: 'Holidays', colour: '#8fb900', shown: true, writable: false, url: 'https://calendar.example/holidays/', tag: '' },
    ],
    events: [
      event('dentist', LOCAL, at(0, 9), 1, 'Dentist', { place: 'Harbour Street 12', notes: 'Bring the insurance card.\nAsk about the night guard.', reminders: [-3600, -86400] }),
      event('lunch', 'family', at(0, 12, 30), 1, 'Lunch with Ada', { place: 'Café Fjord' }),
      event('call', LOCAL, at(0, 13), 0.5, 'Call the bank', { reminders: [-300] }),
      event('birthday', 'family', 0, 0, 'Grandma’s birthday', { ...whole(0, 1), reminders: [MORNING] }),
      event('trip', 'family', 0, 0, 'Lisbon', { ...whole(5, 4) }),
      event('winter', 'holidays', 0, 0, 'School holidays', { ...whole(-4, 12) }),
      event('review', LOCAL, at(1, 10), 2, 'Project review', { place: 'Room 5' }),
      event('train', LOCAL, at(2, 7, 40), 3, 'Train to Aarhus'),
      event('night', LOCAL, at(3, 22), 9, 'Night shift'),
      event('garden', 'family', at(-3, 15), 2, 'Garden'),
      event('film', 'family', at(9, 20), 2, 'Film night'),
      { ...event('choir', 'family', at(0, 0), 0, 'Choir'), ics: weekly(addDays(monday, 1 - 70)), repeats: true, place: 'Town hall', reminders: [-1800] },
    ],
  };
}

/** For `npx vite`: a phone with a full calendar. */
export async function pretendCalendar(): Promise<void> {
  pretendWhereNeeded();
  await store.load();
  if (store.account('pretend')) return;
  const { calendars, events } = pretendEvents();
  await store.change({ accounts: { save: [{ id: 'pretend', kind: 'caldav', url: 'https://calendar.example/', user: 'ada@calendar.example', password: 'pretend', home: 'https://calendar.example/', error: null }] }, calendars: { save: calendars }, events: { save: events } });
}
