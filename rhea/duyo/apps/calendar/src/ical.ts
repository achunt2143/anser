/**
 * iCalendar (RFC 5545), the form in which servers keep events: reading it, writing it back without losing what is not
 * understood, and times in other time zones.
 */

/** A time as it is on a clock on the wall somewhere: milliseconds as if that clock showed UTC. */
export type Wall = number;

export interface Property {
  /** In capitals: `DTSTART`. */
  name: string;
  /** All in front of the colon, as it was written: `DTSTART;TZID=Europe/Berlin`. */
  head: string;
  value: string;
}

export interface Component {
  name: string;
  properties: Property[];
  components: Component[];
}

// ---- Text ------------------------------------------------------------------------------------------------------------

/** Where the value begins: at the first colon that is not between quotation marks. */
function split(line: string): [string, string] | null {
  let quoted = false;
  for (let at = 0; at < line.length; at++) {
    if (line[at] === '"') quoted = !quoted;
    else if (line[at] === ':' && !quoted) return [line.slice(0, at), line.slice(at + 1)];
  }
  return null;
}

/** The first component in a text; `null` when there is none. */
export function parse(text: string): Component | null {
  const root: Component = { name: '', properties: [], components: [] };
  const open = [root];
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const parts = split(line);
    if (!parts) continue;
    const [head, value] = parts;
    const name = head.split(';')[0]!.trim().toUpperCase();
    const last = open.at(-1)!;
    if (name === 'BEGIN') {
      const component = { name: value.trim().toUpperCase(), properties: [], components: [] };
      last.components.push(component);
      open.push(component);
    } else if (name === 'END') {
      if (open.length > 1) open.pop();
    } else {
      last.properties.push({ name, head, value });
    }
  }
  return root.components[0] ?? null;
}

const encoder = new TextEncoder();

/** Lines are at most 75 bytes long; what is longer goes on in the next one, after a space. */
function fold(line: string): string {
  let out = '';
  let bytes = 0;
  for (const letter of line) {
    const size = encoder.encode(letter).length;
    if (bytes + size > 75) {
      out += '\r\n ';
      bytes = 1;
    }
    out += letter;
    bytes += size;
  }
  return out;
}

export function write({ name, properties, components }: Component): string {
  return [`BEGIN:${name}\r\n`, ...properties.map(({ head, value }) => `${fold(`${head}:${value}`)}\r\n`), ...components.map(write), `END:${name}\r\n`].join('');
}

const readText = (value: string) => value.replace(/\\([\\;,nN])/g, (_, letter: string) => (letter.toLowerCase() === 'n' ? '\n' : letter));
const writeText = (value: string) => value.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

export const property = (of: Component, name: string): Property | undefined => of.properties.find((one) => one.name === name);
export const textOf = (of: Component, name: string): string => readText(property(of, name)?.value ?? '');

export function parameter({ head }: Property, name: string): string | null {
  const found = new RegExp(`;${name}=(?:"([^"]*)"|([^;:]*))`, 'i').exec(head);
  return found ? (found[1] ?? found[2]!) : null;
}

/** Writes a property in place of what there was of that name. Without a value it is taken out. */
export function put(into: Component, head: string, value: string | null): void {
  const name = head.split(';')[0]!;
  const at = into.properties.findIndex((one) => one.name === name);
  const others = into.properties.filter((one) => one.name !== name);
  if (value !== null) others.splice(at < 0 ? others.length : at, 0, { name, head, value });
  into.properties = others;
}
export const putText = (into: Component, name: string, value: string): void => put(into, name, value ? writeText(value) : null);

// ---- Time zones ------------------------------------------------------------------------------------------------------

const HOUR = 3_600_000;
const formats = new Map<string, Intl.DateTimeFormat | null>();

function formatOf(zone: string): Intl.DateTimeFormat | null {
  let format = formats.get(zone);
  if (format === undefined) {
    try {
      format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    } catch {
      format = null;
    }
    formats.set(zone, format);
  }
  return format;
}

/** The engine's name for a zone. Some programs put a path in front: `/mozilla.org/20050126_1/Europe/Berlin`. */
export function knownZone(name: string): string | null {
  if (/^(utc|gmt|z|etc\/(utc|gmt))$/i.test(name)) return 'UTC';
  const parts = name.replace(/^\/+/, '').split('/');
  for (let from = 0; from < parts.length; from++) {
    const zone = parts.slice(from).join('/');
    // `EST` alone means New York to those who write it, and the engine takes it for a zone without summer time.
    if (/^[A-Za-z_]+\/[A-Za-z_+\-/0-9]+$/.test(zone) && formatOf(zone)) return zone;
  }
  return null;
}

const offsets = new Map<string, number>();
/** How far a zone is ahead of UTC at a moment. */
function offsetAt(zone: string, moment: number): number {
  if (zone === 'UTC') return 0;
  // Clocks change on a quarter of an hour everywhere.
  const quarter = Math.floor(moment / (HOUR / 4));
  const key = `${zone} ${quarter}`;
  let offset = offsets.get(key);
  if (offset === undefined) {
    const at = quarter * (HOUR / 4);
    const part = Object.fromEntries(formatOf(zone)!.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
    offset = Date.UTC(part['year']!, part['month']! - 1, part['day'], part['hour'], part['minute'], part['second']) - at;
    if (offsets.size > 20_000) offsets.clear();
    offsets.set(key, offset);
  }
  return offset;
}

/** A time zone that an event is written in: one the engine knows, one that is described with the event, or the phone's own. */
export interface Zone {
  /** As in `TZID`; empty for the phone's own. */
  name: string;
  known: string | null;
  described: Component | null;
}
export const UTC: Zone = { name: 'UTC', known: 'UTC', described: null };
export const HERE: Zone = { name: '', known: null, described: null };

export const wallOf = (date: Date): Wall => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds());
const hereAt = (wall: Wall): number => {
  const at = new Date(wall);
  return new Date(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), at.getUTCHours(), at.getUTCMinutes(), at.getUTCSeconds()).getTime();
};

const readOffset = (value: string): number => {
  const [, sign, hours, minutes] = /^([+-])(\d\d)(\d\d)/.exec(value.trim()) ?? ['', '+', '0', '0'];
  return (sign === '-' ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) * 60_000;
};

/** From a description in the event: summer and winter time each say since when they hold, and how that repeats. */
function describedOffset(zone: Component, wall: Wall): number {
  let latest = -Infinity;
  let offset: number | null = null;
  for (const part of zone.components) {
    const start = property(part, 'DTSTART');
    const to = property(part, 'TZOFFSETTO');
    if (!start || !to) continue;
    const first = readWall(start.value);
    if (offset === null) offset = readOffset(property(part, 'TZOFFSETFROM')?.value ?? to.value);
    const rule = property(part, 'RRULE');
    const since = rule ? (repeat(readRule(rule.value), first, wall - 400 * 24 * HOUR, wall).at(-1) ?? -Infinity) : first <= wall ? first : -Infinity;
    if (since > latest) {
      latest = since;
      offset = readOffset(to.value);
    }
  }
  return offset ?? 0;
}

/** The moment at which a clock in a zone shows this. */
export function momentOf(wall: Wall, zone: Zone): number {
  if (zone.known) {
    const guess = wall - offsetAt(zone.known, wall);
    return wall - offsetAt(zone.known, guess);
  }
  return zone.described ? wall - describedOffset(zone.described, wall) : hereAt(wall);
}

/** What a clock in a zone shows at a moment. */
export function wallIn(moment: number, zone: Zone): Wall {
  if (zone.known) return moment + offsetAt(zone.known, moment);
  return zone.described ? moment + describedOffset(zone.described, moment + describedOffset(zone.described, moment)) : wallOf(new Date(moment));
}

// ---- Times -----------------------------------------------------------------------------------------------------------

const readWall = (value: string): Wall => {
  const [, year, month, day, hour, minute, second] = /^\s*(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?)?/.exec(value) ?? [];
  return year ? Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour ?? 0), Number(minute ?? 0), Number(second ?? 0)) : NaN;
};

export interface Time {
  wall: Wall;
  /** A day, without a time. */
  day: boolean;
  zone: Zone;
}

/** The zone a property is written in. `calendar` has the descriptions. */
function zoneOf(of: Property, calendar: Component): Zone {
  if (/Z\s*$/.test(of.value)) return UTC;
  const name = parameter(of, 'TZID');
  if (!name) return HERE;
  const known = knownZone(name);
  const described = known ? null : (calendar.components.find((one) => one.name === 'VTIMEZONE' && textOf(one, 'TZID') === readText(name)) ?? null);
  return { name, known, described };
}

/** All times in a property: `EXDATE` has several. */
export function timesIn(of: Property, calendar: Component): Time[] {
  return of.value.split(',').map((value) => {
    const one = { ...of, value: value.split('/')[0]! };
    return { wall: readWall(value), day: !/T/i.test(value), zone: zoneOf(one, calendar) };
  });
}
export const timeIn = (of: Component, name: string, calendar: Component): Time | null => {
  const found = property(of, name);
  const time = found && timesIn(found, calendar)[0]!;
  return time && !Number.isNaN(time.wall) ? time : null;
};

/** `P1DT2H`, in milliseconds. */
export function readDuration(value: string): number {
  const [, sign, weeks, days, hours, minutes, seconds] = /^\s*([+-]?)P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/i.exec(value) ?? [];
  const all = ((Number(weeks ?? 0) * 7 + Number(days ?? 0)) * 24 + Number(hours ?? 0)) * 3600 + Number(minutes ?? 0) * 60 + Number(seconds ?? 0);
  return (sign === '-' ? -1 : 1) * all * 1000;
}

/** `-PT5M` for -300. */
export function writeDuration(seconds: number): string {
  const all = Math.abs(seconds);
  const [days, hours, minutes, rest] = [Math.floor(all / 86400), Math.floor(all / 3600) % 24, Math.floor(all / 60) % 60, all % 60];
  const time = `${hours ? `${hours}H` : ''}${minutes ? `${minutes}M` : ''}${rest ? `${rest}S` : ''}`;
  return `${seconds < 0 ? '-' : ''}P${days ? `${days}D` : ''}${time || !days ? `T${time || '0S'}` : ''}`;
}

const digits = (wall: Wall) => new Date(wall).toISOString().slice(0, 19).replace(/[-:]/g, '');
/** `20261228T090000Z`, or `20261228` for a day. */
export const writeWall = (wall: Wall, day: boolean): string => (day ? digits(wall).slice(0, 8) : digits(wall));

// ---- What repeats ----------------------------------------------------------------------------------------------------

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const DAY = 24 * HOUR;

export interface Rule {
  every: string;
  interval: number;
  count: number | null;
  /** As written: a moment when it ends with Z. */
  until: string | null;
  months: number[];
  weeks: number[];
  yearDays: number[];
  monthDays: number[];
  /** `{ day: 1, nth: -1 }` is the last Monday; `nth` 0 is each one. */
  days: Array<{ day: number; nth: number }>;
  hours: number[];
  minutes: number[];
  seconds: number[];
  /** Of all in a month (week, year), only the first, the last … */
  places: number[];
  weekStart: number;
}

export function readRule(value: string): Rule {
  const part = Object.fromEntries(value.trim().toUpperCase().split(';').map((one) => one.split('=') as [string, string]));
  const numbers = (name: string) => (part[name] ? part[name].split(',').map(Number) : []);
  return {
    every: part['FREQ'] ?? '',
    interval: Math.max(1, Number(part['INTERVAL'] ?? 1) || 1),
    count: part['COUNT'] ? Number(part['COUNT']) : null,
    until: part['UNTIL'] ?? null,
    months: numbers('BYMONTH'),
    weeks: numbers('BYWEEKNO'),
    yearDays: numbers('BYYEARDAY'),
    monthDays: numbers('BYMONTHDAY'),
    days: (part['BYDAY'] ?? '').split(',').flatMap((one) => {
      const [, nth, day] = /^([+-]?\d+)?(\w\w)$/.exec(one) ?? [];
      return day ? [{ day: DAYS.indexOf(day), nth: Number(nth ?? 0) }] : [];
    }),
    hours: numbers('BYHOUR'),
    minutes: numbers('BYMINUTE'),
    seconds: numbers('BYSECOND'),
    places: numbers('BYSETPOS'),
    weekStart: Math.max(0, DAYS.indexOf(part['WKST'] ?? 'MO')),
  };
}

const CLOCK: Record<string, number> = { HOURLY: HOUR, MINUTELY: 60_000, SECONDLY: 1000 };
const mod = (a: number, b: number) => ((a % b) + b) % b;
/** The day a week begins on, which begins with the weekday `first`. */
const weekOf = (day: Wall, first: number): Wall => day - mod(new Date(day).getUTCDay() - first, 7) * DAY;
/** The first week of a year is the first with four days in it. */
const firstWeek = (year: number, first: number): Wall => weekOf(Date.UTC(year, 0, 4), first);

/** Whether a day is one of the rule's. Where the rule says nothing, the first time does. */
function dayFits(rule: Rule, day: Wall): boolean {
  const date = new Date(day);
  const [year, month, monthDay, weekday] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), date.getUTCDay()];
  if (rule.months.length && !rule.months.includes(month + 1)) return false;
  if (rule.monthDays.length) {
    const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    if (!rule.monthDays.includes(monthDay) && !rule.monthDays.includes(monthDay - length - 1)) return false;
  }
  const newYear = Date.UTC(year, 0, 1);
  const yearDay = (day - newYear) / DAY + 1;
  const yearLength = (Date.UTC(year + 1, 0, 1) - newYear) / DAY;
  if (rule.yearDays.length && !rule.yearDays.includes(yearDay) && !rule.yearDays.includes(yearDay - yearLength - 1)) return false;
  if (rule.weeks.length) {
    // The last days of December can be in the first week of the next year, and the other way round.
    const own = [year + 1, year, year - 1].find((one) => day >= firstWeek(one, rule.weekStart))!;
    const week = Math.floor((day - firstWeek(own, rule.weekStart)) / (7 * DAY)) + 1;
    const weeks = (firstWeek(own + 1, rule.weekStart) - firstWeek(own, rule.weekStart)) / (7 * DAY);
    if (!rule.weeks.includes(week) && !rule.weeks.includes(week - weeks - 1)) return false;
  }
  if (rule.days.length) {
    const inMonth = rule.every === 'MONTHLY' || (rule.every === 'YEARLY' && rule.months.length > 0);
    const place = inMonth ? monthDay : yearDay;
    const length = inMonth ? new Date(Date.UTC(year, month + 1, 0)).getUTCDate() : yearLength;
    const counts = inMonth || rule.every === 'YEARLY';
    const from = Math.floor((place - 1) / 7) + 1;
    const back = -(Math.floor((length - place) / 7) + 1);
    if (!rule.days.some(({ day: wanted, nth }) => wanted === weekday && (!nth || !counts || nth === from || nth === back))) return false;
  }
  return true;
}

/** The times of a rule from `from` to `to`, both included. A rule without an end is counted from near `from`, not from its beginning. */
export function repeat(rule: Rule, start: Wall, from: Wall, to: Wall, until = Infinity): Wall[] {
  const found: Wall[] = [];
  const end = Math.min(to, until);
  const clock = CLOCK[rule.every];
  const first = new Date(start);
  const today = Math.floor(start / DAY) * DAY;
  const full: Rule = { ...rule };
  if (!clock) {
    if (!rule.weeks.length && !rule.yearDays.length && !rule.monthDays.length && !rule.days.length) {
      if (rule.every === 'YEARLY' && !rule.months.length) full.months = [first.getUTCMonth() + 1];
      if (rule.every === 'YEARLY' || rule.every === 'MONTHLY') full.monthDays = [first.getUTCDate()];
      if (rule.every === 'WEEKLY') full.days = [{ day: first.getUTCDay(), nth: 0 }];
    }
  }
  const or = (list: number[], own: number) => (list.length ? list : [own]);
  const hours = or(rule.hours, first.getUTCHours());
  const minutes = or(rule.minutes, first.getUTCMinutes());
  const seconds = or(rule.seconds, first.getUTCSeconds());
  const times = hours.flatMap((hour) => minutes.flatMap((minute) => seconds.map((second) => ((hour * 60 + minute) * 60 + second) * 1000))).sort((a, b) => a - b);

  /** The days of the period at `index`, and the first moment of it. */
  const period = (index: number): [Wall, Wall] => {
    const step = index * rule.interval;
    if (rule.every === 'YEARLY') return [Date.UTC(first.getUTCFullYear() + step, 0, 1), Date.UTC(first.getUTCFullYear() + step + 1, 0, 1)];
    if (rule.every === 'MONTHLY') return [Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + step, 1), Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + step + 1, 1)];
    if (rule.every === 'WEEKLY') return [weekOf(today, rule.weekStart) + step * 7 * DAY, weekOf(today, rule.weekStart) + (step * 7 + 7) * DAY];
    return [today + step * DAY, today + (step + 1) * DAY];
  };
  const LENGTHS: Record<string, number> = { YEARLY: 366 * DAY, MONTHLY: 31 * DAY, WEEKLY: 7 * DAY, DAILY: DAY };
  const length = clock ?? LENGTHS[rule.every];
  if (!length) return start >= from && start <= end ? [start] : [];

  let left = rule.count ?? Infinity;
  /** Takes one; says whether that was the last. */
  const take = (wall: Wall): boolean => {
    if (wall < start) return false;
    if (wall > end || left <= 0) return true;
    left--;
    if (wall >= from) found.push(wall);
    return false;
  };
  // Counted ones have to be counted from the first; the others may be begun shortly before what is asked for.
  let index = rule.count === null && from > start ? Math.max(0, Math.floor((from - start) / length / rule.interval) - 1) : 0;
  if (clock) {
    const fits = (wall: Wall) => {
      const at = new Date(wall);
      return dayFits(full, Math.floor(wall / DAY) * DAY) && (!rule.hours.length || rule.hours.includes(at.getUTCHours())) && (!rule.minutes.length || rule.every === 'HOURLY' || rule.minutes.includes(at.getUTCMinutes())) && (!rule.seconds.length || rule.every !== 'SECONDLY' || rule.seconds.includes(at.getUTCSeconds()));
    };
    for (; ; index++) {
      const at = start + index * rule.interval * clock;
      if (at > end || left <= 0) break;
      if (!fits(at)) continue;
      const hour = Math.floor(at / HOUR) * HOUR;
      const minute = Math.floor(at / 60_000) * 60_000;
      const all = rule.every === 'HOURLY' ? minutes.flatMap((m) => seconds.map((s) => hour + (m * 60 + s) * 1000)) : rule.every === 'MINUTELY' ? seconds.map((s) => minute + s * 1000) : [at];
      if (all.sort((a, b) => a - b).some(take)) break;
    }
    return found;
  }
  for (; ; index++) {
    const [begins, ends] = period(index);
    if (begins > end || left <= 0) break;
    let all: Wall[] = [];
    for (let day = begins; day < ends; day += DAY) if (dayFits(full, day)) for (const time of times) all.push(day + time);
    if (rule.places.length) all = all.filter((_, at) => rule.places.includes(at + 1) || rule.places.includes(at - all.length));
    if (all.some(take)) break;
  }
  return found;
}
