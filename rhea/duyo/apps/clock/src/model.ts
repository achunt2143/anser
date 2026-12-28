/** What a clock knows, without any of its looks: no Duyo in here, so it is tested on its own. */

export interface Alarm {
  /** Given by the store when it is first saved. */
  id?: number;
  hour: number;
  minute: number;
  label: string;
  /** Days it repeats on, 0 is Sunday. None: it rings once. */
  days: number[];
  /** A file of shared/resources/media/alarms, or `''` for none. */
  sound: string;
  vibrate: boolean;
  /** Minutes. */
  snooze: number;
  /** What the phone is to wake up for: the numbers of its alarms. None: it is off. */
  set: { normal?: number; snooze?: number };
}

/** What rings: an alarm, or the timer that ran out. */
export interface Due {
  type: 'alarm' | 'timer';
  id?: number;
  hour?: number;
  minute?: number;
  label: string;
  sound: string;
  vibrate: boolean;
}

export interface Lap {
  id: number;
  /** How long this lap took, in ms. */
  time: number;
}

/** Text, some of it stronger: what `rhea.Toast` says. */
export type Words = Array<string | { strong: string }>;

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The week as it is listed: Monday first. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0].map((value) => ({ value, label: DAYS[value]! }));

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const newAlarm = (now: Date): Alarm => ({ hour: now.getHours(), minute: now.getMinutes(), label: '', days: [], sound: 'ac_awake.opus', vibrate: true, snooze: 10, set: {} });

export const isOn = (alarm: Alarm): boolean => alarm.set.normal !== undefined || alarm.set.snooze !== undefined;

/** The next time of day and week that the alarm is for, after `now`; on or off. */
export function nextRing(alarm: Alarm, now: Date): Date {
  const due = new Date(now);
  due.setHours(alarm.hour, alarm.minute, 0, 0);
  // By the calendar and not by adding 24 hours, which is wrong on the day the clocks change.
  while (due <= now || (alarm.days.length > 0 && !alarm.days.includes(due.getDay()))) {
    due.setDate(due.getDate() + 1);
    due.setHours(alarm.hour, alarm.minute, 0, 0);
  }
  return due;
}

const two = (value: number): string => String(value).padStart(2, '0');

export const timeValue = (hour: number, minute: number): string => `${two(hour)}:${two(minute)}`;

export function timeText(hour: number, minute: number, hour12: boolean): string {
  return hour12 ? `${hour % 12 || 12}:${two(minute)} ${hour < 12 ? 'AM' : 'PM'}` : timeValue(hour, minute);
}

export function repeatText(days: readonly number[]): string {
  const has = (...wanted: number[]) => days.length === wanted.length && wanted.every((day) => days.includes(day));
  if (days.length === 0) return 'Never';
  if (days.length === 7) return 'Every day';
  if (has(1, 2, 3, 4, 5)) return 'Weekdays';
  if (has(0, 6)) return 'Weekends';
  return WEEK.filter(({ value }) => days.includes(value))
    .map(({ label }) => label.slice(0, 3))
    .join(', ');
}

const count = (n: number, unit: string): string => `${n === 1 && unit !== 'hour' && unit !== 'day' ? 'one' : n} ${unit}${n === 1 ? '' : 's'}`;

/** "The alarm is set for 12 hours and 4 minutes from now." */
export function untilWords(ms: number): Words {
  const minutes = Math.floor((ms % HOUR) / MINUTE);
  const rest = minutes === 0 ? 'less than a minute' : count(minutes, 'minute');
  const [first, second] =
    ms >= DAY ? [count(Math.floor(ms / DAY), 'day'), count(Math.floor((ms % DAY) / HOUR), 'hour')] : ms >= HOUR ? [count(Math.floor(ms / HOUR), 'hour'), rest] : [rest, ''];
  return ['The alarm is set for ', { strong: first }, second ? ` and ${second} from now.` : ' from now.'];
}

/** `03:07.42`, and hours in front once there are any. */
export function stopwatchText(ms: number): string {
  const hundredths = Math.floor(ms / 10);
  const seconds = Math.floor(hundredths / 100);
  const hours = Math.floor(seconds / 3600);
  return `${hours ? `${hours}:` : ''}${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}.${two(hundredths % 100)}`;
}

/** What is left of a timer; a started second counts, so it is not at zero before it rings. */
export function countdownText(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(seconds / 3600);
  return `${hours ? `${hours}:` : ''}${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}

/** `ac_humming_waves.opus` */
const SOUND_NAMES = ['awake', 'crystalize', 'cycle', 'digicloud', 'humming_waves', 'into_the_void', 'lightly', 'mobile', 'pinger', 'skip', 'tri', 'universal'];
const capital = (word: string) => (word === 'the' ? word : word[0]!.toUpperCase() + word.slice(1));
export const SOUNDS = [{ value: '', label: 'No sound' }, ...SOUND_NAMES.map((name) => ({ value: `ac_${name}.opus`, label: name.split('_').map(capital).join(' ') }))];
