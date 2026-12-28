import type { Component } from '@duyojs/duyo';
import { act, fireEvent, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open, settle, tap, text, texts } from '#kit/test/open.js';
import { playing } from '#kit/test/setup.js';

import { list, turnOn } from '../alarms.js';
import { newAlarm, SOUNDS, type Alarm, type Due } from '../model.js';
import { clockPack } from '../parts.js';
import '../views/App.js';
import '../views/Ring.js';

const MINUTE = 60_000;
let phone: PretendPhone;
let apps: Component[] = [];
const opened: string[] = [];

/** Moves the clock on, without waiting. Only the date is made up: the database needs real timers. */
const pass = (ms: number) => vi.setSystemTime(Date.now() + ms);
const clock = async () => {
  const result = open({ kind: 'Clock.App' }, clockPack);
  apps.push(result.app);
  await settle(20);
  return result;
};
const alarm = (what: Partial<Alarm> = {}): Alarm => ({ ...newAlarm(new Date()), hour: 7, minute: 0, ...what });
const set = () => [...phone.alarms.values()].map(({ date, data }) => [date.toString().slice(0, 21), data]);
/** What the phone does when an alarm of its own is due. */
const wake = async (which = 0) => {
  const [id, { date, data }] = [...phone.alarms][which]!;
  phone.alarms.delete(id);
  vi.setSystemTime(date);
  await act(async () => phone.send('alarm', { id, date, data }));
  await settle(20);
};
const address = (): Due => JSON.parse(decodeURIComponent(opened.at(-1)!.split('#')[1]!));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T06:58:00') }); // a Monday
  phone = pretendPhone();
  opened.length = 0;
  vi.stubGlobal('open', (url: string) => (opened.push(url), { closed: false }));
  vi.stubGlobal('close', vi.fn());
});
afterEach(async () => {
  for (const app of apps) app.destroy();
  apps = [];
  for (const kept of await list()) await (await import('../alarms.js')).remove(kept);
  location.hash = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('has the sounds it offers', () => {
  const folder = join(import.meta.dirname, '../../../../../shared/resources/media/alarms');
  expect(SOUNDS.filter(({ value }) => value && !existsSync(join(folder, value)))).toEqual([]);
});

describe('alarms', () => {
  it('opens with no diagnostics', async () => {
    expect((await clock()).runtime.diagnostics).toEqual([]);
  });

  it('a new one is kept, the phone is asked for it, and the lock screen and status bar know', async () => {
    await clock();
    await tap('New alarm');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Wake up ' } });
    await tap('Done');
    await settle(20);
    expect(texts('.clock-alarm .rhea-item-text')).toEqual(['6:58 AMWake up']);
    expect(text('.rhea-toast')).toBe('The alarm is set for 1 day and 0 hours from now.');
    expect(set()).toEqual([['Tue Dec 29 2026 06:58', { id: expect.any(Number), type: 'normal' }]]);
    expect(phone.settings['alarm.enabled']).toBe(true);
    expect(phone.stores.get('alarms')!.get(1)).toEqual({ hour: '6', minute: '58' });
  });

  it('forgets what was changed when the editor is closed, and asks before it deletes', async () => {
    await turnOn(alarm({ label: 'Tea' }));
    await clock();
    fireEvent.click(document.querySelector('.clock-alarm')!);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Coffee' } });
    await tap('Close');
    expect(texts('.clock-alarm .rhea-item-text')).toEqual(['7:00 AMTea']);
    fireEvent.click(document.querySelector('.clock-alarm')!);
    await tap('Delete alarm');
    expect(texts('.clock-alarm')).toHaveLength(1);
    await tap('Delete');
    await settle(20);
    expect(texts('.clock-alarm')).toEqual([]);
    expect(set()).toEqual([]);
    expect(phone.settings['alarm.enabled']).toBe(false);
    expect(phone.stores.get('alarms')!.get(1)).toEqual({});
  });

  it('a switch turns it off and on without opening it', async () => {
    await turnOn(alarm());
    await clock();
    const toggle = () => screen.getByRole('switch', { name: 'Alarm at 7:00 AM' });
    fireEvent.click(toggle());
    await settle(20);
    expect([set(), toggle().getAttribute('aria-checked'), document.querySelector('.rhea-panel')!.hasAttribute('data-open')]).toEqual([[], 'false', false]);
    fireEvent.click(toggle());
    await settle(20);
    expect(set()).toHaveLength(1);
  });

  it('plays a sound that is chosen, and changes the volume of the phone', async () => {
    await clock();
    await tap('New alarm');
    const slider = screen.getByRole('slider', { name: 'System alarm volume' });
    fireEvent.input(slider, { target: { value: '4' } });
    act(() => void slider.dispatchEvent(new Event('change', { bubbles: true }))); // the browser's own: let go
    await settle(5);
    expect(phone.settings['audio.volume.alarm']).toBe(4);
    expect([...playing].map((sound) => new URL(sound.src).pathname)).toEqual(['/shared/resources/media/alarms/ac_awake.opus']);
    await tap('Close');
    expect(playing.size).toBe(0);
  });

  it('writes the times anew when the phone changes to 24 hours', async () => {
    await turnOn(alarm({ hour: 19 }));
    await clock();
    Object.assign(navigator, { mozHour12: false });
    await act(async () => void window.dispatchEvent(new Event('moztimechange')));
    expect(texts('.clock-alarm .rhea-item-title')).toEqual(['19:00']);
  });
});

describe('when the phone wakes up for an alarm', () => {
  it('opens the window that rings, and an alarm without days is off after', async () => {
    await turnOn(alarm({ label: 'Up' }));
    await clock();
    await wake();
    expect(opened).toHaveLength(1);
    expect(address()).toMatchObject({ type: 'alarm', hour: 7, minute: 0, label: 'Up', sound: 'ac_awake.opus', vibrate: true });
    expect(phone.awake).toEqual(['cpu']);
    expect(set()).toEqual([]);
    expect(screen.getByRole('switch', { name: 'Alarm at 7:00 AM' }).getAttribute('aria-checked')).toBe('false');
  });

  it('one that repeats is set for its next day at once', async () => {
    await turnOn(alarm({ days: [1, 3] }));
    await clock();
    await wake();
    expect(set()).toEqual([['Wed Dec 30 2026 07:00', { id: expect.any(Number), type: 'normal' }]]);
  });

  it('a second one waits for the window that is open', async () => {
    await turnOn(alarm({ label: 'One' }));
    await turnOn(alarm({ label: 'Two' }));
    await clock();
    await wake();
    location.hash = opened[0]!.split('#')[1]!;
    apps.push(open({ kind: 'Clock.Ring' }).app);
    await settle(10);
    expect(phone.awake).toEqual(['screen']); // the app let go when the window was there
    await wake();
    expect(opened).toHaveLength(1);
    expect(text('.clock-ring')).toContain('One');
    await tap('Stop');
    expect(text('.clock-ring')).toContain('Two');
    expect(playing.size).toBe(1);
    await tap('Stop');
    expect(window.close).toHaveBeenCalledOnce();
    expect([playing.size, phone.awake]).toEqual([0, []]);
  });

  it('snoozes, for as long as the alarm says', async () => {
    const { id } = await turnOn(alarm({ snooze: 5, days: [1, 2] }));
    await clock();
    await wake();
    location.hash = opened[0]!.split('#')[1]!;
    apps.push(open({ kind: 'Clock.Ring' }).app);
    await tap('Snooze');
    await settle(20);
    expect(window.close).toHaveBeenCalledOnce();
    expect(set()).toEqual([
      ['Tue Dec 29 2026 07:00', { id, type: 'normal' }],
      ['Mon Dec 28 2026 07:05', { id, type: 'snooze' }],
    ]);
    await wake(1);
    expect(address()).toMatchObject({ id });
    expect((await list())[0]!.set).toEqual({ normal: expect.any(Number) });
  });
});

it('still has the alarms of the Clock before it', async () => {
  await turnOn(alarm()); // makes the database
  const db = await new Promise<IDBDatabase>((resolve) => {
    const request = indexedDB.open('alarms', 7);
    request.onsuccess = () => resolve(request.result);
  });
  db.transaction('alarms', 'readwrite')
    .objectStore('alarms')
    .add({ registeredAlarms: { normal: 40 }, repeat: { 1: true, 5: true }, hour: 5, minute: 30, label: 'Early', sound: null, vibrate: false, snooze: '5' });
  await settle(10);
  db.close();
  expect((await list())[0]).toEqual({ id: expect.any(Number), hour: 5, minute: 30, label: 'Early', days: [1, 5], sound: '', vibrate: false, snooze: 5, set: { normal: 40 } });
});

describe('timer and stopwatch', () => {
  const turn = (name: string, times: number) => {
    for (let i = 0; i < times; i++) fireEvent.keyDown(screen.getByRole('spinbutton', { name }), { key: 'ArrowDown' });
  };
  const figures = () => texts('.clock-figures .clock-digits');

  it('a timer needs a time, pauses, gets a minute more, and the phone wakes up for its end', async () => {
    await clock();
    fireEvent.click(screen.getByRole('tab', { name: 'Timer' }));
    expect(screen.getAllByRole('button', { name: 'Start' })[0]!.hasAttribute('disabled')).toBe(true);
    turn('Minutes', 2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Start' })[0]!);
    await settle();
    expect(set()[0]![0]).toBe('Mon Dec 28 2026 07:00');
    pass(MINUTE);
    await tap('Pause');
    await settle();
    expect([phone.alarms.size, figures()[0]]).toEqual([0, '01:00']);
    await tap('+1 minute');
    expect(figures()[0]).toBe('02:00');
    pass(10 * MINUTE);
    await tap('Resume');
    await settle();
    expect(set()[0]![0]).toBe('Mon Dec 28 2026 07:11');
    await wake();
    expect(address()).toEqual({ type: 'timer', label: '', sound: 'ac_awake.opus', vibrate: true });
    expect(screen.getAllByRole('button', { name: 'Start' })[0]).toBeTruthy(); // it can be set again
    location.hash = opened[0]!.split('#')[1]!;
    apps.push(open({ kind: 'Clock.Ring' }).app);
    expect(text('.clock-ring')).toContain('00:00');
    expect((document.querySelector('.clock-ring .rhea-button') as HTMLElement).style.display).toBe('none');
  });

  it('goes on while the app is closed, and rings if it ran out just before the app opens', async () => {
    localStorage.setItem('clock.countdown', JSON.stringify({ until: Date.now() - 500, left: MINUTE, sound: '', vibrate: true, alarm: 3 }));
    phone.send('alarm', { data: { type: 'timer', label: '', sound: '', vibrate: true } });
    await clock();
    expect(address()).toMatchObject({ type: 'timer', sound: '' });
  });

  it('the stopwatch counts laps, stands, goes on, starts over, and keeps the screen on while it runs', async () => {
    await clock();
    fireEvent.click(screen.getByRole('tab', { name: 'Stopwatch' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Start' }).at(-1)!);
    expect(phone.awake).toEqual(['screen']);
    pass(2300);
    await tap('Lap');
    pass(1300);
    await tap('Lap');
    expect(texts('.clock-lap')).toEqual(['Lap 200:01.30', 'Lap 100:02.30']);
    await tap('Pause');
    expect(phone.awake).toEqual([]);
    pass(5000);
    expect(figures().at(-1)).toBe('00:03.60');
    await tap('Resume');
    pass(400);
    await tap('Pause');
    expect(figures().at(-1)).toBe('00:04.00');
    await tap('Reset');
    expect([figures().at(-1), texts('.clock-lap')]).toEqual(['00:00.00', []]);
  });
});
