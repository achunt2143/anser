import type { Component } from '@duyojs/duyo';
import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { kept } from '#kit/db.js';
import { settle, text } from '#kit/test/open.js';

import { fiveDaysOf, keptDay, LOCAL, reminderText, sideBySide, startText, weeksOf } from '../model.js';
import * as store from '../store.js';
import { alarms, app, at, day, event, lines, openLine, phone, start, tap, type } from './helpers.js';

describe('words and places', () => {
  it('says reminders as people do', () => {
    expect([0, -300, -3600, -7200, -86400, -5400].map((one) => reminderText(one, false))).toEqual(['At time of event', '5 minutes before', '1 hour before', '2 hours before', '1 day before', '90 minutes before']);
    expect([32400, 32400 - 86400, 32400 - 14 * 86400].map((one) => reminderText(one, true))).toEqual(['On day of event', '1 day before', '2 weeks before']);
    expect([5, 0, -3, 120, 60 * 24].map((minutes) => startText(minutes * 60_000, 0))).toEqual(['starting in 5 minutes', 'starting now', 'started 3 minutes ago', 'starting in 2 hours', 'starting in 1 day']);
  });
  it('knows which weeks show a month, and which five days a week', () => {
    expect(weeksOf(new Date(2026, 1, 10), 0)).toHaveLength(4); // February 2026 begins on a Sunday
    expect(weeksOf(new Date(2026, 7, 10), 0)).toHaveLength(6);
    expect(weeksOf(new Date(2026, 7, 10), 1)[0]).toEqual(new Date(2026, 6, 27));
    expect([fiveDaysOf(new Date(2026, 11, 31)), fiveDaysOf(new Date(2027, 0, 2))]).toEqual([new Date(2026, 11, 28), new Date(2027, 0, 2)]);
  });
  it('puts what is at the same time next to each other', () => {
    const placed = sideBySide([{ start: 0, end: 60 }, { start: 30, end: 90 }, { start: 60, end: 120 }, { start: 120, end: 130 }]);
    expect(placed.map(({ column, columns }) => [column, columns])).toEqual([[0, 2], [1, 2], [0, 2], [0, 1]]);
  });
});

describe('the calendar', () => {
  it('shows a month with its days, and the events of one', async () => {
    await store.change({ events: { save: [event({ title: 'Dentist', start: at('2026-12-28T09:00'), end: at('2026-12-28T10:00') }), event({ title: 'Lisbon', allDay: true, start: keptDay(new Date(2026, 11, 28)), end: keptDay(new Date(2026, 11, 31)) }), event({ title: 'Night shift', start: at('2026-12-30T22:00'), end: at('2026-12-31T06:00') })] } });
    await start();
    expect(text('.rhea-header-title')).toBe('December 2026');
    expect(lines()).toEqual([['All day', 'Lisbon'], ['9:00 AM', 'Dentist']]);
    await day('Thursday, December 31, 2026, 1 event');
    expect([text('.rhea-subheader'), lines()]).toEqual(['Thursday, December 31, 2026', [['…', 'Night shift']]]);
    await day('Tuesday, December 1, 2026$');
    expect(text('.rhea-calendar-nothing')).toBe('No Events');
    await tap('Today');
    expect(lines()).toHaveLength(2);
  });

  it('makes an event, has the phone wake it, and tells Home', async () => {
    await start();
    await tap('New event');
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);
    type('Title', ' Tea with Ada ');
    type('Location', 'Harbour');
    await tap('Save');
    await settle(400);
    expect(store.eventsOf(LOCAL)).toMatchObject([{ title: 'Tea with Ada', place: 'Harbour', start: at('2026-12-28T11:00'), end: at('2026-12-28T12:00'), reminders: [-300], allDay: false }]);
    expect(lines()).toEqual([['11:00 AM', 'Tea with Ada']]);
    expect(alarms()).toEqual([['Dec 28 2026 10:55', 'reminder']]);
    expect(phone.settings['rhea.calendar.upcoming']).toEqual([{ title: 'Tea with Ada', start: at('2026-12-28T11:00'), end: at('2026-12-28T12:00'), allDay: false }]);
  });

  it('keeps how long an event is, and does not let it end before it begins', async () => {
    await start();
    await tap('New event');
    const form = document.querySelector('.rhea-stack .rhea-panel, .rhea-panel[data-open]')!;
    expect(form).toBeTruthy();
    const edit = (app!['$'] as Record<string, Component>)['pages']!['pages'] as Component[];
    const page = edit[0]!.children[0] as Component & { $: Record<string, Component>; details(): { start: number; end: number; allDay: boolean; reminders: number[] } };
    const set = (name: string, value: string) => act(async () => void (page.$[name]!.set('value', value), page.$[name]!.bubble('onChange', { value })));
    await set('startTime', '23:30');
    expect([page.$['endDate']!['value'], page.$['endTime']!['value']]).toEqual(['2026-12-29', '00:30']);
    await set('endDate', '2026-12-28');
    expect(text('.rhea-toast')).toBe('The event cannot end before its start time.');
    expect(page.details()).toMatchObject({ start: at('2026-12-28T23:30'), end: at('2026-12-29T00:30') });
    await act(async () => void fireEvent.click(screen.getByRole('switch', { name: 'All day' })));
    expect(page.details()).toEqual({ title: '', place: '', notes: '', allDay: true, start: keptDay(new Date(2026, 11, 28)), end: keptDay(new Date(2026, 11, 30)), reminders: [32400] });
    await act(async () => void fireEvent.click(screen.getByRole('switch', { name: 'All day' })));
    expect(page.details()).toMatchObject({ allDay: false, start: at('2026-12-28T23:30'), end: at('2026-12-29T00:30'), reminders: [-300] });
  });

  it('changes an event and deletes it, but asks first', async () => {
    await store.change({ events: { save: [event({ title: 'Dentist', start: at('2026-12-28T09:00'), end: at('2026-12-28T10:00'), reminders: [-3600] })] } });
    await start();
    await openLine();
    expect([text('.calendar-title'), text('.calendar-when'), text('.calendar-reminder')]).toEqual(['Dentist', 'Monday, December 28, 2026 from 9:00 AM to 10:00 AM', '1 hour before']);
    await tap('Edit');
    type('Title', 'Dentist again');
    await tap('Save');
    await settle(400);
    expect(lines()).toEqual([['9:00 AM', 'Dentist again']]);
    await openLine();
    await tap('Edit');
    await tap('Delete event');
    expect(store.eventsOf(LOCAL)).toHaveLength(1);
    await tap('Delete');
    await settle(400);
    expect(lines()).toEqual([]);
  });

  it('makes one where a finger was twice, on the day page', async () => {
    await start();
    await act(async () => void fireEvent.click(screen.getByRole('tab', { name: 'Day' })));
    expect(text('.rhea-header-title')).toBe('Mon, Dec 28');
    fireEvent.click(document.querySelectorAll('.rhea-calendar-column')[1]!, { clientY: 15 * 56 + 10 });
    await tap('New event, Monday, December 28, 2026, 3:00 PM');
    type('Title', 'Tea');
    await tap('Save');
    await settle(30);
    expect(store.eventsOf(LOCAL)).toMatchObject([{ start: at('2026-12-28T15:00') }]);
    expect(await kept.get('calendar.view', '')).toBe('day');
  });

  it('hides a calendar', async () => {
    await store.change({ events: { save: [event({ title: 'Dentist', start: at('2026-12-28T09:00'), end: at('2026-12-28T10:00') })] } });
    await start();
    expect(lines()).toHaveLength(1);
    await tap('Calendars');
    await act(async () => void fireEvent.click(screen.getByRole('checkbox', { name: 'Offline calendar' })));
    await settle(30);
    expect(lines()).toHaveLength(0);
  });
});
