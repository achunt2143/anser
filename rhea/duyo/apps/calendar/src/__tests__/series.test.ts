import { describe, expect, it } from 'vitest';

import { momentOf, parse, readDuration, readRule, repeat, write, writeDuration } from '../ical.js';
import { DAY, HOUR, keptDay, type Event } from '../model.js';
import { occurrences, readEvent, writeEvent } from '../series.js';
import { icsFrom } from './server.js';

const event = (ics: string): Event => ({ id: 'one', calendarId: 'c', url: '', etag: '', ...readEvent(ics)!, ics });
const starts = (ics: string, from: string, to: string) => occurrences(event(ics), Date.parse(from), Date.parse(to)).sort((a, b) => a.start - b.start).map(({ start }) => new Date(start).toISOString().slice(0, 16));
const rule = (text: string, from: string, to: string, start = '2026-01-31T09:00Z') => repeat(readRule(text), Date.parse(start), Date.parse(from), Date.parse(to)).map((wall) => new Date(wall).toISOString().slice(0, 10));

describe('rules', () => {
  it('skips months that have no such day', () => expect(rule('FREQ=MONTHLY;COUNT=4', '2026-01-01', '2027-01-01')).toEqual(['2026-01-31', '2026-03-31', '2026-05-31', '2026-07-31']));
  it('finds the last Friday', () => expect(rule('FREQ=MONTHLY;BYDAY=-1FR', '2026-02-01', '2026-04-30')).toEqual(['2026-02-27', '2026-03-27', '2026-04-24']));
  it('finds the last working day', () => expect(rule('FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1', '2026-02-01', '2026-06-01')).toEqual(['2026-02-27', '2026-03-31', '2026-04-30', '2026-05-29']));
  it('keeps every second week where it began', () => expect(rule('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH', '2036-01-01', '2036-02-01', '2026-01-01T09:00Z')).toEqual(['2036-01-01', '2036-01-03', '2036-01-15', '2036-01-17', '2036-01-29', '2036-01-31']));
  it('has leap days', () => expect(rule('FREQ=YEARLY', '2026-01-01', '2033-01-01', '2024-02-29T00:00Z')).toEqual(['2028-02-29', '2032-02-29']));
  it('comes to an end when nothing fits', () => expect(rule('FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30', '2026-01-01', '2100-01-01')).toEqual([]));
});

describe('text', () => {
  it('reads folded lines, quoted zones and escaped letters', () => {
    const read = readEvent(icsFrom('a', ['SUMMARY:A long\r\n  name\\, with\\; signs\\nand lines', 'DTSTART;X-A="b:c;d";TZID="Europe/Berlin":20260701T100000', 'DURATION:PT1H30M']))!;
    expect(read.title).toBe('A long name, with; signs\nand lines');
    expect([read.start, read.end]).toEqual([Date.parse('2026-07-01T08:00Z'), Date.parse('2026-07-01T09:30Z')]);
  });
  it('folds what is long by bytes, and loses nothing', () => {
    const text = write(parse(icsFrom('a', [`SUMMARY:${'Fjørd ☃ '.repeat(30)}`, 'DTSTART:20260701T100000Z']))!);
    expect(Math.max(...text.split('\r\n').map((line) => new TextEncoder().encode(line).length))).toBeLessThanOrEqual(75);
    expect(readEvent(text)!.title).toBe('Fjørd ☃ '.repeat(30));
  });
  it('knows durations both ways', () => {
    for (const [text, seconds] of [['-PT5M', -300], ['PT0S', 0], ['-P1DT2H', -93600], ['P14D', 1209600], ['PT9H', 32400]] as const) {
      expect(readDuration(text)).toBe(seconds * 1000);
      expect(writeDuration(seconds)).toBe(text);
    }
    expect(readDuration('-P2W')).toBe(-14 * DAY);
  });
});

describe('time zones', () => {
  const berlin = { name: 'Europe/Berlin', known: 'Europe/Berlin', described: null };
  it('stay on the wall when the clocks change', () => {
    expect(starts(icsFrom('a', ['DTSTART;TZID=Europe/Berlin:20260323T090000', 'RRULE:FREQ=WEEKLY']), '2026-03-20T00:00Z', '2026-04-01T00:00Z')).toEqual(['2026-03-23T08:00', '2026-03-30T07:00']);
    expect(new Date(momentOf(Date.UTC(2026, 9, 25, 3, 0), berlin)).toISOString()).toBe('2026-10-25T02:00:00.000Z');
  });
  it('are read from the event when nobody knows their name', () => {
    const zone = 'BEGIN:VTIMEZONE\r\nTZID:Our office\r\nBEGIN:STANDARD\r\nDTSTART:16011028T030000\r\nRRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10\r\nTZOFFSETFROM:+0200\r\nTZOFFSETTO:+0100\r\nEND:STANDARD\r\nBEGIN:DAYLIGHT\r\nDTSTART:16010325T020000\r\nRRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3\r\nTZOFFSETFROM:+0100\r\nTZOFFSETTO:+0200\r\nEND:DAYLIGHT\r\nEND:VTIMEZONE';
    expect(starts(icsFrom('a', ['DTSTART;TZID=Our office:20260323T090000', 'RRULE:FREQ=WEEKLY'], zone), '2026-03-20T00:00Z', '2026-04-01T00:00Z')).toEqual(['2026-03-23T08:00', '2026-03-30T07:00']);
    expect(starts(icsFrom('a', ['DTSTART;TZID=Our office:20261224T180000'], zone), '2026-12-01T00:00Z', '2027-01-01T00:00Z')).toEqual(['2026-12-24T17:00']);
  });
  it('ends with the last one, though that is said in UTC', () => {
    expect(starts(icsFrom('a', ['DTSTART;TZID=Asia/Tokyo:20261201T083000', 'RRULE:FREQ=DAILY;UNTIL=20261202T233000Z']), '2026-11-01T00:00Z', '2027-01-01T00:00Z')).toEqual(['2026-11-30T23:30', '2026-12-01T23:30', '2026-12-02T23:30']);
  });
});

describe('what repeats', () => {
  const series = [
    'BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Choir', 'DTSTART;TZID=Europe/Berlin:20261201T190000', 'DTEND;TZID=Europe/Berlin:20261201T203000', 'RRULE:FREQ=WEEKLY', 'EXDATE:20261208T180000Z', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER;RELATED=END:-PT2H', 'END:VALARM', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a', 'RECURRENCE-ID;TZID=Europe/Berlin:20261215T190000', 'SUMMARY:Choir, elsewhere', 'DTSTART;TZID=Europe/Berlin:20261216T200000', 'DTEND;TZID=Europe/Berlin:20261216T210000', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:a', 'RECURRENCE-ID;TZID=Europe/Berlin:20261222T190000', 'STATUS:CANCELLED', 'DTSTART;TZID=Europe/Berlin:20261222T190000', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\n');
  it('leaves out what was taken out, and moves what was moved', () => {
    const all = occurrences(event(series), Date.parse('2026-12-01T00:00Z'), Date.parse('2027-01-01T00:00Z')).sort((a, b) => a.start - b.start);
    expect(all.map(({ title, start }) => [title, new Date(start).toISOString().slice(0, 16)])).toEqual([['Choir', '2026-12-01T18:00'], ['Choir, elsewhere', '2026-12-16T19:00'], ['Choir', '2026-12-29T18:00']]);
    expect(all.map(({ reminders }) => reminders)).toEqual([[-1800], [], [-1800]]);
    expect(event(series).repeats).toBe(true);
  });
  it('has whole days on the same date everywhere', () => {
    const all = occurrences(event(icsFrom('a', ['SUMMARY:Rent', 'DTSTART;VALUE=DATE:20260101', 'RRULE:FREQ=MONTHLY;UNTIL=20260301'])), new Date(2026, 0, 15).getTime(), new Date(2027, 0, 1).getTime());
    expect(all.map(({ start, end, allDay }) => [new Date(start).toString().slice(4, 21), new Date(end).toString().slice(4, 15), allDay])).toEqual([['Feb 01 2026 00:00', 'Feb 02 2026', true], ['Mar 01 2026 00:00', 'Mar 02 2026', true]]);
  });
  it('shows one that began before the time asked for', () => {
    expect(starts(icsFrom('a', ['DTSTART:20261201T220000Z', 'DTEND:20261202T060000Z', 'RRULE:FREQ=DAILY']), '2026-12-10T01:00Z', '2026-12-10T02:00Z')).toEqual(['2026-12-09T22:00']);
  });
});

describe('writing', () => {
  const details = { title: 'Tea; with Ada', place: '', notes: 'One\nTwo', allDay: false, start: Date.parse('2026-12-28T14:00Z'), end: Date.parse('2026-12-28T15:00Z'), reminders: [-300, -86400] };
  it('makes an event that reads the same', () => {
    const ics = writeEvent(details, 'new');
    expect(readEvent(ics)).toEqual({ ...details, repeats: false });
    expect(ics).toContain('DTSTART:20261228T140000Z\r\n');
    const day = { ...details, allDay: true, start: keptDay(new Date(2026, 11, 28)), end: keptDay(new Date(2026, 11, 30)) };
    expect(writeEvent(day, 'new')).toContain('DTSTART;VALUE=DATE:20261228\r\nDTEND;VALUE=DATE:20261230\r\n');
  });
  it('changes only what was changed', () => {
    const before = icsFrom('a', ['SEQUENCE:4', 'SUMMARY:Tea', 'DTSTART;TZID=Europe/Berlin:20261228T150000', 'DURATION:PT1H', 'ATTENDEE;CN="Lovelace, Ada":mailto:ada@example.org', 'X-COLOR:red', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT5M', 'X-SNOOZE:1', 'END:VALARM']);
    const named = writeEvent({ ...readEvent(before)!, title: 'Coffee' }, 'a', before, 0);
    expect(named.replace('SUMMARY:Coffee', 'SUMMARY:Tea').replace('SEQUENCE:5', 'SEQUENCE:4').replace('DTSTAMP:19700101T000000Z', 'DTSTAMP:20261201T000000Z').replace('LAST-MODIFIED:19700101T000000Z\r\n', '')).toBe(before);
    const moved = writeEvent({ ...readEvent(before)!, start: details.start + HOUR, end: details.end + HOUR }, 'a', before, 0);
    expect(moved).toContain('DTSTART;TZID=Europe/Berlin:20261228T160000\r\n');
    expect(moved).toContain('DTEND;TZID=Europe/Berlin:20261228T170000\r\n');
    expect(moved).not.toContain('DURATION');
  });
});
