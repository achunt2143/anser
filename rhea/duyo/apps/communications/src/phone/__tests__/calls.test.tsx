import { open, settle, tap, text, texts } from '#kit/test/open.js';
import { rheaPhonePack } from '@duyojs/rhea/phone';
import { headsetAsks } from '#kit/calls/running.js';
import { pretendCall, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { callsPack } from '../parts.js';
import { clockText } from '../views/Calls.js';

let phone: PretendPhone;
let closed: ReturnType<typeof vi.fn>;

beforeEach(() => {
  phone = pretendPhone({ 'lockscreen.locked': false });
  phone.contacts.set('1', { id: '1', givenName: ['Ada'], familyName: ['Lovelace'], name: ['Ada Lovelace'], tel: [{ type: ['mobile'], value: '+1 555 0101' }] });
  phone.contacts.set('2', { id: '2', givenName: ['Alan'], familyName: ['Turing'], name: ['Alan Turing'], tel: [{ type: ['work'], value: '+1 555 0102' }] });
  closed = vi.fn();
  vi.spyOn(window, 'close').mockImplementation(closed);
});

const start = async () => {
  const app = open({ kind: 'Phone.Calls' }, rheaPhonePack, callsPack);
  await settle(120);
  return app;
};
const connected = (number: string) => {
  const call = phone.line.begin(pretendCall(number));
  call.to('connected');
  return call;
};
/** Somebody calls while the window is there. */
const ring = async (number: string) => {
  let call!: ReturnType<PretendPhone['ring']>;
  await act(async () => void (call = phone.ring(number)));
  return call;
};
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const says = () => texts('.line > span');

describe('The window of the calls', () => {
  test('has the picture of who calls behind it', async () => {
    Object.assign(URL, { createObjectURL: () => 'blob:ada', revokeObjectURL: () => {} });
    Object.assign(phone.contacts.get('1')!, { photo: [new Blob(['ada'], { type: 'image/png' })] });
    phone.ring('+15550101');
    await start();
    expect(document.querySelector<HTMLElement>('.calls-photo-some')!.style.backgroundImage).toMatch(/blob:ada/);
  });

  test('rings until it is answered, counts, and goes after the end', async () => {
    const call = phone.ring('+15550101');
    await start();
    expect(text('.line > b')).toBe('Ada Lovelace');
    expect(text('.line > small')).toBe('Mobile, +15550101');
    expect(says()).toEqual(['Incoming call']);
    expect(phone.awake.sort()).toEqual(['high-priority', 'screen']);
    expect(button('End call')).toBe(null);
    await tap('Answer');
    expect(call.state).toBe('connected');
    expect(phone.awake).toEqual(['high-priority']);
    expect(says()).toEqual(['0:00']);
    await settle(1100);
    expect(says()).toEqual(['0:01']);
    await tap('End call');
    expect(says()).toEqual(['Call ended, 0:01']);
    expect(closed).not.toHaveBeenCalled();
    await settle(2100);
    expect(closed).toHaveBeenCalled();
  });

  test('has to be drawn to one side when the phone is locked', async () => {
    phone.settings['lockscreen.locked'] = true;
    const call = phone.ring('+15550101');
    await start();
    const handle = document.querySelector('.slide-handle')!;
    vi.spyOn(document.querySelector('.slide')!, 'getBoundingClientRect').mockReturnValue({ width: 328 } as DOMRect);
    const draw = async (to: number) => {
      await act(async () => void fireEvent(handle, new MouseEvent('pointerdown', { clientX: 180, bubbles: true })));
      await act(async () => void fireEvent(handle, new MouseEvent('pointermove', { clientX: 180 + to, bubbles: true })));
      await act(async () => void fireEvent.pointerUp(handle));
    };
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Answer' }), { detail: 1 }));
    await draw(60);
    expect(call.state).toBe('incoming');
    await draw(130);
    expect(call.state).toBe('connected');
  });

  test('sends tones, mutes, and turns the speaker on', async () => {
    connected('+15550101');
    await start();
    await tap('Mute');
    await tap('Speaker');
    expect([phone.line.muted, phone.line.speakerEnabled]).toEqual([true, true]);
    expect(button('Mute')!.getAttribute('aria-pressed')).toBe('true');
    await tap('Keypad');
    for (const key of ['1', '2', 'hash']) await tap(key);
    expect(phone.line.tones).toBe('12#');
    expect(text('.calls-typed')).toBe('12#');
    await tap('Hide keypad');
    expect(button('Mute')).toBeTruthy();
    await tap('Hold');
    expect(says()).toEqual(['On hold']);
    await tap('Hold');
    expect(says()[0]).toMatch(/^0:0/);
  });

  test('takes a second caller: ignored, or taken while the first one waits', async () => {
    const first = connected('+15550101');
    await start();
    let second = await ring('+15550102');
    expect(says()[1]).toBe('Calls you, too');
    await tap('Ignore call');
    expect([first.state, second.state]).toEqual(['connected', 'disconnected']);
    second = await ring('+15550102');
    await tap('Hold and answer');
    expect([first.state, second.state]).toEqual(['held', 'connected']);
    await tap(/^Go on with: Ada Lovelace/);
    expect([first.state, second.state]).toEqual(['connected', 'held']);
    const third = await ring('333');
    expect(third.state).toBe('incoming');
  });

  test('ends the first call for the second', async () => {
    const first = connected('+15550101');
    await start();
    const second = await ring('+15550102');
    await tap('End and answer');
    expect([first.state, second.state]).toEqual(['disconnected', 'connected']);
    expect(texts('.line > b')).toEqual(['Alan Turing']);
  });

  test('puts two calls together, and takes them apart', async () => {
    connected('+15550101');
    const second = connected('+15550102');
    await start();
    expect(button('Add call')).toBe(null);
    await tap('Merge');
    expect(texts('.line > b')).toEqual(['Conference (2)']);
    await tap(/^Show who takes part/);
    await settle(350);
    await tap('End the call with Alan Turing');
    await settle(350);
    expect(second.state).toBe('disconnected');
    expect(texts('.line > b')).toEqual(['Ada Lovelace']);
  });

  test('does what the button of a headset asks', async () => {
    const call = phone.ring('1');
    const press = () => ['headset-button-press', 'headset-button-release'].forEach(headsetAsks);
    press();
    expect(call.state).toBe('connected');
    press();
    expect(call.state).toBe('disconnected');
  });

  test('goes by itself when the call was over before it was there', async () => {
    await start();
    await settle(2100);
    expect(closed).toHaveBeenCalled();
    expect(clockText(3_723_000)).toBe('1:02:03');
  });
});
