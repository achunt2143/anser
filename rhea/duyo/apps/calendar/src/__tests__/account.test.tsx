import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { openDb } from '#kit/db.js';
import { settle, text, texts } from '#kit/test/open.js';

import { DAY, HOUR, LOCAL } from '../model.js';
import { readEvent } from '../series.js';
import * as store from '../store.js';
import { sync } from '../sync.js';
import { alarms, at, day, erase, lines, notes, openLine, server, start, tap, type, wake } from './helpers.js';
import { icsFrom } from './server.js';

describe('an account', () => {
  const add = async (password = 'pretend') => {
    await start();
    await tap('Calendars');
    for (const name of ['Settings', 'Add account', 'CalDAV']) await tap(name);
    type('Server', 'calendar.example');
    type('User name', 'ada');
    type('Password', password);
    await tap('Done');
    await settle(450);
  };
  const names = () => store.calendars().map(({ name, writable }) => [name, writable]);
  const remote = () => store.calendars().find(({ name }) => name === 'Work & more')!;

  it('is found from its address alone, and brings its calendars', async () => {
    server.put('work', 'a.ics', icsFrom('a', ['SUMMARY:Meeting', 'DTSTART:20261228T140000', 'DTEND:20261228T150000']));
    server.put('work', 'old.ics', icsFrom('old', ['SUMMARY:Long ago', 'DTSTART:20250101T140000', 'DTEND:20250101T150000']));
    server.put('holidays', 'b.ics', icsFrom('b', ['SUMMARY:New Year', 'DTSTART;VALUE=DATE:20200101', 'RRULE:FREQ=YEARLY']));
    await add();
    expect(names()).toEqual([['Offline calendar', true], ['Holidays', false], ['Work & more', true]]);
    expect(store.eventsOf(remote().id).map(({ title }) => title)).toEqual(['Meeting']);
    expect(lines()).toEqual([['2:00 PM', 'Meeting']]);
    expect(alarms()).toContainEqual(['Dec 28 2026 10:35', 'sync']);
    await day('Friday, January 1, 2027');
    expect(lines()).toEqual([['All day', 'New Year']]);
  });

  it('says what is wrong with a password', async () => {
    await add('no');
    expect(text('.calendar-wrong')).toBe('Wrong login and/or password');
    expect(names()).toHaveLength(1);
  });

  it('brings only what is new, and forgets what is gone', async () => {
    server.put('work', 'a.ics', icsFrom('a', ['SUMMARY:Meeting', 'DTSTART:20261228T140000', 'DTEND:20261228T150000']));
    server.put('work', 'b.ics', icsFrom('b', ['SUMMARY:Lunch', 'DTSTART:20261228T120000', 'DTEND:20261228T130000']));
    await add();
    const { id } = store.eventsOf(remote().id).find(({ title }) => title === 'Meeting')!;
    server.asked.length = 0;
    await sync();
    expect(server.asked.map(({ method }) => method)).toEqual(['PROPFIND']); // Nothing has another tag.
    server.put('work', 'a.ics', icsFrom('a', ['SUMMARY:Meeting, later', 'DTSTART:20261228T160000', 'DTEND:20261228T170000']));
    server.remove('work', 'b.ics');
    server.asked.length = 0;
    await act(async () => void (await sync()));
    expect(server.asked.map(({ method, body }) => [method, (body.match(/D:href>\/[^<]*/g) ?? []).length])).toEqual([['PROPFIND', 0], ['REPORT', 0], ['REPORT', 1]]);
    expect(store.eventsOf(remote().id)).toMatchObject([{ id, title: 'Meeting, later' }]);
  });

  it('gets the events made here, and the changes', async () => {
    await add();
    await settle(400);
    await store.wish({ calendar: remote().id });
    await tap('Back');
    await settle(400);
    await tap('New event');
    type('Title', 'Tea');
    await tap('Save');
    await settle(60);
    const [name, { ics }] = [...server.calendars.get('work')!.items][0]!;
    expect(readEvent(ics)).toMatchObject({ title: 'Tea', start: at('2026-12-28T11:00') });
    const [made] = store.eventsOf(remote().id);
    expect(made).toMatchObject({ title: 'Tea', url: `https://calendar.example/dav/calendars/work/${name}`, etag: server.calendars.get('work')!.items.get(name)!.etag });

    // Somebody else changes it while the page is open.
    await settle(400);
    await openLine();
    await tap('Edit');
    server.put('work', name, icsFrom(name.slice(0, -4), ['SUMMARY:Coffee', 'DTSTART:20261228T110000', 'DTEND:20261228T120000']));
    type('Title', 'Cocoa');
    await tap('Save');
    await settle(60);
    expect(text('.calendar-wrong')).toBe('This event was changed elsewhere in the meantime. Please look at it again.');
    expect(store.eventsOf(remote().id)).toMatchObject([{ title: 'Coffee' }]);
    expect(readEvent(server.calendars.get('work')!.items.get(name)!.ics)!.title).toBe('Coffee');
  });

  it('may not change what repeats or can only be read', async () => {
    server.put('work', 'a.ics', icsFrom('a', ['SUMMARY:Standup', 'DTSTART:20261228T090000', 'DTEND:20261228T091500', 'RRULE:FREQ=DAILY']));
    await add();
    await settle(400);
    await openLine();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(text('.calendar-title')).toBe('Standup');
    expect(texts('.rhea-note')).toContain('This event repeats. It can only be changed where it was made.');
  });

  it('is synchronized when the phone says so, and tells once that its password is wrong', async () => {
    await add();
    server.password = 'another';
    server.put('work', 'a.ics', icsFrom('a', ['DTSTART:20261228T140000Z']));
    await wake();
    await settle(60);
    await wake();
    await settle(60);
    expect(notes.map(({ title, options }) => [title, options.body])).toEqual([['Calendar sync error', 'ada: Wrong login and/or password']]);
    expect(alarms().map(([date, type]) => type === 'sync' && date).filter(Boolean)).toEqual(['Dec 28 2026 11:05']);
    server.password = 'pretend';
    await act(async () => void (await sync()));
    expect(store.accounts().map(({ error }) => error)).toEqual([null, null]);
  });
});

it('takes over what Gaia’s Calendar had', async () => {
  await erase('b2g-calendar');
  const old = await openDb('b2g-calendar', 15, (db) => {
    for (const name of ['accounts', 'calendars', 'events', 'settings']) db.createObjectStore(name, { keyPath: '_id' });
  });
  const wall = Date.UTC(2026, 11, 28, 9);
  const transaction = old.transaction(['accounts', 'calendars', 'events', 'settings'], 'readwrite');
  const put = (name: string, value: unknown) => transaction.objectStore(name).put(value);
  put('accounts', { _id: 'local', providerType: 'Local' });
  put('accounts', { _id: 7, providerType: 'Caldav', preset: 'caldav', domain: 'https://calendar.example', entrypoint: '/', user: 'ada', password: 'pretend', calendarHome: '/dav/calendars/' });
  put('accounts', { _id: 8, providerType: 'Caldav', preset: 'google', domain: 'https://google.example', oauth: {}, user: 'x' });
  put('calendars', { _id: 'local-first', accountId: 'local', localDisplayed: true, remote: { name: 'Offline calendar' } });
  put('calendars', { _id: 9, accountId: 7, localDisplayed: false, color: '#df4784', remote: { name: 'Work', url: '/dav/calendars/work/', privilegeSet: ['read', 'write-content'] } });
  put('events', { _id: 'local-first-1', calendarId: 'local-first', remote: { title: 'Dentist', location: 'Harbour', description: '', start: { utc: wall, offset: new Date(wall).getTimezoneOffset() * -60_000 }, end: { utc: wall + HOUR, offset: new Date(wall).getTimezoneOffset() * -60_000 }, alarms: [{ action: 'DISPLAY', trigger: -300 }] } });
  put('events', { _id: 'local-first-2', calendarId: 'local-first', remote: { title: 'Holiday', start: { utc: wall - 9 * HOUR, offset: 0, tzid: 'floating', isDate: true }, end: { utc: wall - 9 * HOUR + DAY, offset: 0, tzid: 'floating', isDate: true } } });
  put('settings', { _id: 'standardAlarmDefault', value: '-900' });
  put('settings', { _id: 'syncFrequency', value: null });
  await new Promise((resolve) => (transaction.oncomplete = resolve));
  old.close();

  await store.change({ accounts: { remove: [LOCAL] }, calendars: { remove: [LOCAL] } });
  store.forget();
  await start();
  await waitFor(() => expect(lines()).toEqual([['All day', 'Holiday'], ['9:00 AM', 'Dentist']]));
  expect(store.wished()).toMatchObject({ timed: -900, wholeDay: 32400, every: null });
  expect(store.accounts().map(({ user, home }) => [user, home])).toEqual([['', ''], ['ada', 'https://calendar.example/dav/calendars/']]);
  expect(store.calendars()[1]).toMatchObject({ name: 'Work', colour: '#df4784', shown: false, writable: true });
  server.put('work', 'a.ics', icsFrom('a', ['SUMMARY:Meeting', 'DTSTART:20261228T140000', 'DTEND:20261228T150000']));
  await act(async () => void (await sync()));
  expect(store.eventsOf('old-9')).toMatchObject([{ title: 'Meeting' }]);
  await erase('b2g-calendar');
});
