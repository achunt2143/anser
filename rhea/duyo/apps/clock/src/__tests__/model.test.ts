import { describe, expect, it } from 'vitest';

import { countdownText, newAlarm, nextRing, repeatText, SOUNDS, stopwatchText, timeText, untilWords, type Alarm } from '../model.js';

const at = (text: string) => new Date(text);
const alarm = (what: Partial<Alarm> = {}): Alarm => ({ ...newAlarm(at('2026-12-27T06:00')), hour: 7, minute: 0, ...what });
const MINUTE = 60_000;

describe('when an alarm rings', () => {
  it.each([
    ['later today', {}, '2026-12-27T06:59:30', '2026-12-27T07:00'],
    ['tomorrow, at the very minute it rang', {}, '2026-12-27T07:00', '2026-12-28T07:00'],
    ['on the next of its days', { days: [3] }, '2026-12-27T08:00', '2026-12-30T07:00'],
    ['in a week, if its only day is today and it is past', { days: [0] }, '2026-12-27T08:00', '2027-01-03T07:00'],
  ])('%s', (_name, what, now, due) => {
    expect(nextRing(alarm(what), at(now))).toEqual(at(due));
  });

  it('keeps its time on the day the clocks change', () => {
    const due = nextRing(alarm(), at('2027-03-27T08:00'));
    expect([due.getHours(), due.getDate()]).toEqual([7, 28]);
  });
});

describe('what it says', () => {
  it('writes times for either clock', () => {
    expect([timeText(0, 5, true), timeText(12, 0, true), timeText(19, 30, true), timeText(7, 0, false)]).toEqual(['12:05 AM', '12:00 PM', '7:30 PM', '07:00']);
  });

  it('names the days, in the order of the week', () => {
    expect([[], [1, 2, 3, 4, 5], [0, 6], [0, 1, 2, 3, 4, 5, 6], [0, 3, 1]].map(repeatText)).toEqual(['Never', 'Weekdays', 'Weekends', 'Every day', 'Mon, Wed, Sun']);
  });

  it.each([
    [20_000, 'less than a minute', ' from now.'],
    [MINUTE, 'one minute', ' from now.'],
    [12 * 60 * MINUTE + 4 * MINUTE, '12 hours', ' and 4 minutes from now.'],
    [25 * 60 * MINUTE, '1 day', ' and 1 hour from now.'],
  ])('says how long until %i ms', (ms, strong, end) => {
    expect(untilWords(ms)).toEqual(['The alarm is set for ', { strong }, end]);
  });

  it('has a name for every sound', () => {
    expect(SOUNDS.slice(0, 2).concat(SOUNDS[7]!)).toEqual([
      { value: '', label: 'No sound' },
      { value: 'ac_awake.opus', label: 'Awake' },
      { value: 'ac_lightly.opus', label: 'Lightly' },
    ]);
    expect(SOUNDS.find(({ value }) => value === 'ac_into_the_void.opus')!.label).toBe('Into the Void');
  });

  it('writes running times', () => {
    expect([stopwatchText(3_600), stopwatchText(3_661_230), countdownText(60_000), countdownText(59_001), countdownText(-5), countdownText(3_600_000)]).toEqual(['00:03.60', '1:01:01.23', '01:00', '01:00', '00:00', '1:00:00']);
  });
});
