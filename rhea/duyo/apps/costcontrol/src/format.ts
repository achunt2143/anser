import { hour12 } from '#kit';

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const NEVER_PERIOD = 30 * DAY;
const NEVER_ANCHOR = 21 * DAY;

export type DataUnit = 'B' | 'KB' | 'MB' | 'GB';
export type TrackingPeriod = 'monthly' | 'weekly' | 'never';

export function toMidnight(input: Date | number | string): Date {
  const d = new Date(input);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Fixed-decimal rounding in decimal byte powers (1000), matching Gaia's Usage units. */
export function roundData(bytes: number, positions = 2): [string, DataUnit] {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1_000) return [safe.toFixed(positions), 'B'];
  if (safe < 1_000_000) return [(safe / 1_000).toFixed(positions), 'KB'];
  if (safe < 1_000_000_000) return [(safe / 1_000_000).toFixed(positions), 'MB'];
  return [(safe / 1_000_000_000).toFixed(positions), 'GB'];
}

function smartPositions(value: number, delta = 0): number {
  if (Math.trunc(value) === value) return 0;
  if (value < 10) return Math.max(0, 2 + delta);
  if (value < 100) return Math.max(0, 1 + delta);
  return 0;
}

export function smartRound(bytes: number, delta = 0): [string, DataUnit] {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1_000) return [safe.toFixed(smartPositions(safe, delta)), 'B'];
  if (safe < 1_000_000) {
    const kb = safe / 1_000;
    return [kb.toFixed(smartPositions(kb, delta)), 'KB'];
  }
  if (safe < 1_000_000_000) {
    const mb = safe / 1_000_000;
    return [mb.toFixed(smartPositions(mb, delta)), 'MB'];
  }
  const gb = safe / 1_000_000_000;
  return [gb.toFixed(smartPositions(gb, delta)), 'GB'];
}

export const formatPair = ([value, unit]: [string | number, DataUnit]): string => `${value} ${unit}`;

export const formatBytes = (bytes: number, positions = 2): string => formatPair(roundData(bytes, positions));

export const formatSmartBytes = (bytes: number, delta = 0): string => formatPair(smartRound(bytes, delta));

export function dataLimitBytes(value: number, unit: 'MB' | 'GB'): number {
  return Math.max(0, Number(value) || 0) * (unit === 'GB' ? 1_000_000_000 : 1_000_000);
}

export function telephonyMinutes(calltimeMs: number): number {
  return Math.ceil(Math.max(0, calltimeMs) / 60_000);
}

export function shortDate(input: Date | number | string): string {
  return new Date(input).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function longDate(input: Date | number | string): string {
  return new Date(input).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

export function shortTime(input: Date | number | string): string {
  return new Date(input).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: hour12() });
}

export function formatTimestamp(input: Date | number | string | null | undefined, now = new Date()): string {
  if (!input) return 'Never';
  const then = new Date(input);
  const diffDays = Math.floor((toMidnight(now).getTime() - toMidnight(then).getTime()) / DAY);
  const day =
    diffDays === 0 ? 'Today' :
    diffDays === 1 ? 'Yesterday' :
    then.toLocaleDateString('en-US', { weekday: 'short' });
  return `${day}, ${shortTime(then)}`;
}

export function formatPeriod(begin: Date | number | string | null | undefined, end: Date | number | string | null | undefined, now = new Date()): string {
  if (!end) return formatTimestamp(begin, now);
  if (!begin) return formatTimestamp(end, now);
  const a = new Date(begin);
  const b = new Date(end);
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()) {
    return formatTimestamp(b, now);
  }
  return `${shortDate(a)} – ${formatTimestamp(b, now)}`;
}

/** Next automatic reset date for monthly (`1..31`) or weekly (`0..6`, Sunday=0) schedules. */
export function computeNextReset(period: TrackingPeriod, resetTime: number, now = new Date()): Date | null {
  if (period === 'never') return null;
  if (period === 'monthly') {
    const monthday = Math.min(31, Math.max(1, Math.trunc(Number(resetTime) || 1)));
    let month = now.getMonth();
    let year = now.getFullYear();
    if (now.getDate() >= monthday) {
      month = (month + 1) % 12;
      if (month === 0) year++;
    }
    const candidate = new Date(year, month, monthday, 0, 0, 0, 0);
    if (candidate.getDate() !== monthday) {
      // Selected day does not exist in target month (e.g. Feb 30): clamp to last day of that month.
      candidate.setDate(0);
    }
    return toMidnight(candidate);
  }
  const weekday = ((Math.trunc(Number(resetTime) || 0) % 7) + 7) % 7;
  let daysToTarget = weekday - now.getDay();
  if (daysToTarget <= 0) daysToTarget += 7;
  return toMidnight(new Date(now.getTime() + daysToTarget * DAY));
}

export function calculateLowerDate(
  settings: { trackingPeriod: TrackingPeriod; resetTime: number; nextReset: number | null; lastCompleteDataReset: number },
  now = new Date(),
): Date {
  const today = toMidnight(now);
  if (settings.trackingPeriod === 'weekly') {
    const anchor = settings.nextReset ? toMidnight(settings.nextReset) : today;
    return toMidnight(new Date(anchor.getTime() - 7 * DAY));
  }
  if (settings.trackingPeriod === 'monthly') {
    const monthDate = Math.min(31, Math.max(1, Math.trunc(settings.resetTime || 1)));
    if (now.getDate() > monthDate) {
      const current = new Date(today);
      current.setDate(monthDate);
      return toMidnight(current);
    }
    if (now.getDate() < monthDate) {
      let prevMonth = now.getMonth() - 1;
      let prevYear = now.getFullYear();
      if (prevMonth < 0) {
        prevMonth = 11;
        prevYear--;
      }
      const prev = toMidnight(new Date(prevYear, prevMonth, monthDate));
      if (prev.getDate() !== monthDate) {
        const lastPrev = toMidnight(now);
        lastPrev.setDate(0);
        return toMidnight(lastPrev);
      }
      return prev;
    }
    return today;
  }
  const lastReset = toMidnight(settings.lastCompleteDataReset || today);
  if (now.getTime() - lastReset.getTime() >= NEVER_ANCHOR) {
    return toMidnight(new Date(now.getTime() - NEVER_ANCHOR));
  }
  return lastReset;
}

export function calculateUpperDate(
  settings: { trackingPeriod: TrackingPeriod; nextReset: number | null; lastCompleteDataReset: number },
  now = new Date(),
): Date {
  if (settings.trackingPeriod !== 'never' && settings.nextReset) {
    return toMidnight(new Date(settings.nextReset - DAY));
  }
  const lastReset = toMidnight(settings.lastCompleteDataReset || now);
  if (now.getTime() - lastReset.getTime() >= NEVER_ANCHOR) {
    return toMidnight(new Date(now.getTime() + (NEVER_PERIOD - NEVER_ANCHOR)));
  }
  return toMidnight(new Date(lastReset.getTime() + NEVER_PERIOD));
}
