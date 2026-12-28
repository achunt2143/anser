import { HERE, momentOf, parameter, parse, property, put, putText, readDuration, readRule, repeat, textOf, timeIn, timesIn, UTC, wallIn, write, writeDuration, writeWall, type Component, type Time, type Zone } from './ical.js';
import { addDays, DAY, shownDay, type Details, type Event, type Occurrence } from './model.js';

/** Between an event's text on a server and what the app shows of it. */

const vevents = (calendar: Component) => calendar.components.filter(({ name }) => name === 'VEVENT');
const off = (event: Component) => textOf(event, 'STATUS').toUpperCase() === 'CANCELLED';
const moment = ({ wall, day, zone }: Time): number => (day ? wall : momentOf(wall, zone));

function endOf(event: Component, calendar: Component, start: Time): number {
  const end = timeIn(event, 'DTEND', calendar);
  if (end) return Math.max(moment(end), moment(start));
  const length = property(event, 'DURATION');
  if (length) return moment(start) + Math.max(0, readDuration(length.value));
  return moment(start) + (start.day ? DAY : 0);
}

function remindersOf(event: Component, calendar: Component, start: number, end: number): number[] {
  const all = event.components.flatMap((alarm) => {
    const trigger = alarm.name === 'VALARM' && /^(DISPLAY|AUDIO)$/i.test(textOf(alarm, 'ACTION')) && property(alarm, 'TRIGGER');
    if (!trigger) return [];
    if (/^\s*[+-]?P/i.test(trigger.value)) {
      const from = parameter(trigger, 'RELATED')?.toUpperCase() === 'END' ? end - start : 0;
      return [Math.round((readDuration(trigger.value) + from) / 1000)];
    }
    const at = timesIn(trigger, calendar)[0]!;
    return Number.isNaN(at.wall) ? [] : [Math.round((moment(at) - start) / 1000)];
  });
  return [...new Set(all)].sort((a, b) => b - a);
}

function detailsOf(event: Component, calendar: Component): Details | null {
  const start = timeIn(event, 'DTSTART', calendar);
  if (!start) return null;
  const [from, to] = [moment(start), endOf(event, calendar, start)];
  return {
    title: textOf(event, 'SUMMARY'),
    place: textOf(event, 'LOCATION'),
    notes: textOf(event, 'DESCRIPTION'),
    allDay: start.day,
    start: from,
    end: to,
    reminders: remindersOf(event, calendar, from, to),
  };
}

/** An event from its text, as far as it is kept beside it; `null` when there is none in it. */
export function readEvent(ics: string): (Details & { repeats: boolean }) | null {
  const calendar = parse(ics);
  if (!calendar) return null;
  const all = vevents(calendar);
  const main = all.find((one) => !property(one, 'RECURRENCE-ID')) ?? all[0];
  const details = main && detailsOf(main, calendar);
  if (!details) return null;
  return { ...details, repeats: all.length > 1 || ['RRULE', 'RDATE', 'RECURRENCE-ID'].some((name) => property(main, name)) || off(main) };
}

/** What `between` needs of an event that repeats, read once. */
interface Series {
  main: Details | null;
  start: Time;
  /** How long it is, on the clock on the wall for whole days. */
  length: number;
  rules: Array<{ rule: ReturnType<typeof readRule>; until: number }>;
  more: number[];
  /** Not on these, as the clock on the wall shows them where the event is. */
  without: Set<number>;
  changed: Details[];
}
const read = new WeakMap<Event, Series | null>();

function seriesOf(event: Event): Series | null {
  const known = read.get(event);
  if (known !== undefined) return known;
  const calendar = parse(event.ics)!;
  const all = vevents(calendar);
  const main = all.find((one) => !property(one, 'RECURRENCE-ID'));
  const others = all.filter((one) => one !== main);
  const start = timeIn(main ?? all[0]!, 'DTSTART', calendar);
  if (!start) {
    read.set(event, null);
    return null;
  }
  /** Any time, on the wall where the event is. */
  const here = (time: Time): number => (time.day || start.day ? Math.floor(time.wall / DAY) * DAY + (start.day ? 0 : start.wall % DAY) : wallIn(moment(time), start.zone));
  const every = (name: string) => (main?.properties ?? []).filter((one) => one.name === name).flatMap((one) => timesIn(one, calendar)).filter(({ wall }) => !Number.isNaN(wall)).map(here);
  const details = main && !off(main) ? detailsOf(main, calendar) : null;
  const made: Series = {
    main: details,
    start,
    length: details ? details.end - details.start : 0,
    rules: (main?.properties ?? []).filter(({ name }) => name === 'RRULE').map(({ value }) => {
      const rule = readRule(value);
      if (!rule.until) return { rule, until: Infinity };
      const [until] = timesIn({ name: '', head: '', value: rule.until }, calendar);
      // A day alone means until its end.
      return { rule, until: until!.day ? until!.wall + DAY - 1 : until!.zone === UTC && !start.day ? wallIn(until!.wall, start.zone) : until!.wall };
    }),
    more: every('RDATE'),
    without: new Set([...every('EXDATE'), ...others.flatMap((one) => timeIn(one, 'RECURRENCE-ID', calendar) ?? []).map(here)]),
    changed: others.filter((one) => !off(one)).flatMap((one) => detailsOf(one, calendar) ?? []),
  };
  read.set(event, made);
  return made;
}

const shown = (event: Event, details: Details): Occurrence => {
  const { title, place, notes, allDay, reminders } = details;
  const [start, end] = allDay ? [shownDay(details.start).getTime(), shownDay(Math.max(details.end, details.start + DAY)).getTime()] : [details.start, details.end];
  return { key: `${event.id}@${start}`, eventId: event.id, calendarId: event.calendarId, title, place, notes, allDay, start, end, reminders };
};

/** The times of an event that touch the time from `from` to `to`, which is not part of it. */
export function occurrences(event: Event, from: number, to: number): Occurrence[] {
  const touches = ({ start, end }: Occurrence) => start < to && (end > from || start >= from);
  if (!event.repeats) return [shown(event, event)].filter(touches);
  const series = seriesOf(event);
  if (!series) return [];
  const found = series.changed.map((details) => shown(event, details));
  const { main, start, length, rules, more, without } = series;
  if (main) {
    // Two days more on both sides, for the clocks of other zones; what is too much falls out below.
    const [first, last] = [from - length - 2 * DAY, to + 2 * DAY];
    const walls = new Set([start.wall, ...more].filter((wall) => wall >= first && wall <= last));
    for (const { rule, until } of rules) for (const wall of repeat(rule, start.wall, first, last, until)) walls.add(wall);
    for (const wall of walls) {
      if (without.has(wall)) continue;
      const begin = start.day ? wall : momentOf(wall, start.zone);
      found.push(shown(event, { ...main, start: begin, end: begin + length }));
    }
  }
  return found.filter(touches);
}

// ---- Writing ---------------------------------------------------------------------------------------------------------

function putTime(into: Component, name: string, at: number, day: boolean, zone: Zone): void {
  if (day) put(into, `${name};VALUE=DATE`, writeWall(at, true));
  else if (zone.known && zone !== UTC && zone.name === zone.known) put(into, `${name};TZID=${zone.name}`, writeWall(wallIn(at, zone), false));
  else put(into, name, `${writeWall(at, false)}Z`);
}

/** The text of an event with these details; from the one it had, so that nothing else in it is lost. */
export function writeEvent(details: Details, uid: string, before = '', now = Date.now()): string {
  const calendar: Component = (before && parse(before)) || {
    name: 'VCALENDAR',
    properties: [
      { name: 'VERSION', head: 'VERSION', value: '2.0' },
      { name: 'PRODID', head: 'PRODID', value: '-//Anser//Calendar//EN' },
    ],
    components: [],
  };
  let event = vevents(calendar)[0];
  if (!event) {
    event = { name: 'VEVENT', properties: [{ name: 'UID', head: 'UID', value: uid }], components: [] };
    calendar.components.push(event);
  }
  const old = detailsOf(event, calendar);
  const zone = timeIn(event, 'DTSTART', calendar)?.zone ?? HERE;
  put(event, 'DTSTAMP', `${writeWall(now, false)}Z`);
  if (old) put(event, 'LAST-MODIFIED', `${writeWall(now, false)}Z`);
  put(event, 'SEQUENCE', String(old ? Number(property(event, 'SEQUENCE')?.value ?? 0) + 1 : 0));
  putText(event, 'SUMMARY', details.title);
  putText(event, 'LOCATION', details.place);
  putText(event, 'DESCRIPTION', details.notes);
  if (!old || old.start !== details.start || old.end !== details.end || old.allDay !== details.allDay) {
    putTime(event, 'DTSTART', details.start, details.allDay, zone);
    putTime(event, 'DTEND', details.end, details.allDay, zone);
    put(event, 'DURATION', null);
  }
  if (!old || old.reminders.join() !== details.reminders.join()) {
    const others = event.components.filter(({ name }) => name !== 'VALARM');
    const alarms = details.reminders.map((seconds): Component => {
      const alarm: Component = { name: 'VALARM', properties: [], components: [] };
      put(alarm, 'ACTION', 'DISPLAY');
      putText(alarm, 'DESCRIPTION', details.title || 'Reminder');
      put(alarm, 'TRIGGER', writeDuration(seconds));
      return alarm;
    });
    event.components = [...others, ...alarms];
  }
  return write(calendar);
}

/** The last day an event with a whole day ends on, as people say it. */
export const lastDay = ({ start, end }: Pick<Occurrence, 'start' | 'end'>): Date => {
  const last = addDays(new Date(end), -1);
  return last.getTime() < start ? new Date(start) : last;
};
