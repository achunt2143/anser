import type { Component } from '@duyojs/duyo';
import { rheaCalendarPack } from '@duyojs/rhea/calendar';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

import { kept } from '#kit/db.js';
import { pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open, settle, tap as touch } from '#kit/test/open.js';

import { LOCAL, type Event } from '../model.js';
import * as store from '../store.js';
import { todayPack } from '../today.js';
import '../views/App.js';
import { calendarServer, requestsTo, type CalendarServer } from './server.js';

/** A phone, a calendar server and the app, new for each test. */

export let phone: PretendPhone;
export let app: Component | null = null;
export let server: CalendarServer;
export const notes: Array<{ title: string; options: NotificationOptions; click(): void; closed: boolean }> = [];

export const event = (what: Partial<Event>): Event => ({ id: crypto.randomUUID(), calendarId: LOCAL, title: 'Event', place: '', notes: '', allDay: false, start: 0, end: 0, reminders: [], ics: '', url: '', etag: '', repeats: false, ...what });
export const at = (text: string) => new Date(text).getTime();
export const start = async () => {
  app = open({ kind: 'Calendar.App' }, rheaCalendarPack, todayPack).app;
  await settle(30);
};
export const lines = () => [...document.querySelectorAll('.rhea-calendar-line')].map((line) => [line.querySelector('.rhea-calendar-times b')!.textContent, line.querySelector('.rhea-calendar-what b')!.textContent]);
export const alarms = () => [...phone.alarms.values()].map(({ date, data }) => [date.toString().slice(4, 21), (data as { type: string }).type]);
export const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** A page is there when it has slid in. */
export const tap = async (name: string | RegExp) => {
  await touch(name);
  await settle(60);
};
export const openLine = async () => {
  await act(async () => void fireEvent.click(document.querySelector('.rhea-calendar-line')!));
  await settle(60);
};
export const day = (name: string) => act(async () => void fireEvent.click(screen.getAllByRole('gridcell', { name: new RegExp(name) })[0]!));
/** Time goes on, and the phone wakes the calendar for what is due then. */
export const wake = async () => {
  const [id, { date, data }] = [...phone.alarms].sort(([, a], [, b]) => a.date.getTime() - b.date.getTime())[0]!;
  phone.alarms.delete(id);
  vi.setSystemTime(date);
  await act(async () => phone.send('alarm', { id, date, data }));
  await settle(40);
};
export const erase = (name: string) => new Promise((resolve) => Object.assign(indexedDB.deleteDatabase(name), { onsuccess: resolve, onblocked: resolve }));

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T10:20:00') }); // a Monday
  phone = pretendPhone();
  server = calendarServer();
  vi.stubGlobal('XMLHttpRequest', requestsTo(server));
  notes.length = 0;
  vi.stubGlobal(
    'Notification',
    class extends EventTarget {
      constructor(title: string, options: NotificationOptions) {
        super();
        this.#note = { title, options, closed: false, click: () => this.dispatchEvent(new globalThis.Event('click')) };
        notes.push(this.#note);
      }
      #note: (typeof notes)[number];
      close() {
        this.#note.closed = true;
      }
    },
  );
  await store.load();
});
afterEach(async () => {
  app?.destroy();
  app = null;
  await settle(10);
  for (const { id } of store.accounts()) if (id !== LOCAL) await store.removeAccount(id);
  await store.change({ events: { remove: store.eventsOf(LOCAL).map(({ id }) => id) }, calendars: { save: [{ ...store.calendar(LOCAL)!, shown: true }] } });
  await store.wish({ timed: -300, wholeDay: 32400, every: 15, calendar: null });
  await kept.set('calendar.view', 'month');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
