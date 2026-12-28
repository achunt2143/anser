import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { settle, text } from '#kit/test/open.js';

import { keptDay } from '../model.js';
import { readEvent } from '../series.js';
import * as store from '../store.js';
import { alarms, at, event, notes, phone, start, wake } from './helpers.js';
import { icsFrom } from './server.js';

describe('reminders', () => {
  it('come one after the other, each once, and open their event', async () => {
    await store.change({
      events: {
        save: [
          event({ title: 'Dentist', place: 'Harbour 12', start: at('2026-12-28T11:00'), end: at('2026-12-28T12:00'), reminders: [-300, -1800] }),
          event({ title: 'Grandma’s birthday', allDay: true, start: keptDay(new Date(2026, 11, 29)), end: keptDay(new Date(2026, 11, 30)), reminders: [32400 - 86400, 32400] }),
        ],
      },
    });
    await start();
    expect(alarms()).toEqual([['Dec 28 2026 10:30', 'reminder']]);
    await wake();
    expect(notes.map(({ title, options }) => [title, options.body])).toEqual([['Dentist starting in 30 minutes', '11:00 AM – 12:00 PM, Harbour 12']]);
    expect(alarms()).toEqual([['Dec 28 2026 10:55', 'reminder']]);
    await wake();
    await wake();
    expect(notes.slice(1).map(({ title }) => title)).toEqual(['Dentist starting in 5 minutes', 'Grandma’s birthday is today']);
    expect(alarms()).toEqual([['Jan 18 2027 09:00', 'look']]);
    await act(async () => notes[2]!.click());
    await settle(30);
    expect([text('.calendar-title'), text('.rhea-header-title')]).toEqual(['Grandma’s birthday', 'December 2026']);
    expect(notes[2]!.closed).toBe(true);
  });

  it('that were due while the phone was off are told only when they still matter', async () => {
    await store.change({ events: { save: [event({ title: 'Early', start: at('2026-12-28T10:30'), end: at('2026-12-28T11:00'), reminders: [-300] }), event({ title: 'Long', start: at('2026-12-28T10:40'), end: at('2026-12-28T20:00'), reminders: [0] })] } });
    await start();
    const [id, { data }] = [...phone.alarms][0]!;
    phone.alarms.delete(id);
    vi.setSystemTime(new Date('2026-12-28T15:00:00'));
    await act(async () => phone.send('alarm', { id, date: new Date(), data }));
    await settle(30);
    expect(notes.map(({ title }) => title)).toEqual(['Long started 4 hours ago']);
  });

  it('of an event that repeats come again', async () => {
    const ics = icsFrom('choir', ['SUMMARY:Choir', 'DTSTART:20261221T190000', 'DTEND:20261221T203000', 'RRULE:FREQ=WEEKLY', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT30M', 'END:VALARM']);
    await store.change({ events: { save: [event({ ...readEvent(ics)!, ics })] } });
    await start();
    expect(alarms()).toEqual([['Dec 28 2026 18:30', 'reminder']]);
    await wake();
    expect(alarms()).toEqual([['Jan 04 2027 18:30', 'reminder']]);
  });
});
