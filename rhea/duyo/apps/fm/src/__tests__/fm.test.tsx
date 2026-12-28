import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';

import { kept } from '#kit/db.js';
import { pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open, settle, tap, text, texts } from '#kit/test/open.js';

import { pretendRadio, type PretendTuner } from '../pretend.js';
import { fmPack } from '../scale.js';
import '../views/App.js';

let phone: PretendPhone;
let radio: PretendTuner;
const start = async () => {
  const result = open({ kind: 'Fm.App' }, fmPack);
  await settle(20);
  return result;
};
beforeEach(async () => {
  phone = pretendPhone();
  radio = pretendRadio();
  await kept.set('historylist', [{ name: '99.5', frequency: 99.5 }]);
  await kept.set('favlist', { 101.2: { name: '101.2', frequency: 101.2 }, 88: { name: '88', frequency: 88 } });
});

it('plays the last station at once, and lists the favourites in order', async () => {
  const { runtime } = await start();
  expect(runtime.diagnostics).toEqual([]);
  expect([radio.enabled, radio.frequency, text('.fm-figures')]).toEqual([true, 99.5, '99.5MHz']);
  expect(texts('.fm-station .rhea-item-title')).toEqual(['88.0 MHz', '101.2 MHz']);
});

it('tunes by the scale, seeks, and remembers where it is', async () => {
  await start();
  const scale = screen.getByRole('slider', { name: 'Frequency' });
  fireEvent.keyDown(scale, { key: 'ArrowRight' });
  await settle();
  expect(radio.frequency).toBe(99.6);
  await tap('Seek up');
  expect([radio.frequency, scale.getAttribute('aria-valuenow')]).toEqual([100, '100']);
  await settle(10);
  expect(await kept.get('historylist', [])).toEqual([{ name: '100', frequency: 100 }]);
});

it('adds and removes favourites, and tunes to one', async () => {
  await start();
  await tap('Favorite');
  expect(screen.getByRole('button', { name: 'Favorite' }).getAttribute('aria-pressed')).toBe('true');
  await tap('Remove 88.0 MHz');
  await settle(10);
  expect(Object.keys(await kept.get('favlist', {}))).toEqual(['99.5', '101.2']);
  fireEvent.click(document.querySelectorAll('.fm-station')[1]!);
  await settle();
  expect(radio.frequency).toBe(101.2);
});

it('stops without the headset and goes on when it is back, unless it was off', async () => {
  await start();
  act(() => radio.plug(false));
  expect([radio.enabled, text('.rhea-empty')]).toEqual([false, 'Plug in a headsetFM Radio requires a plugged in headset to receive radio signals.']);
  await act(async () => radio.plug(true));
  expect(radio.enabled).toBe(true);
  await tap('Off');
  act(() => radio.plug(false));
  await act(async () => radio.plug(true));
  expect(radio.enabled).toBe(false);
});

it('says so in airplane mode, and uses the loudspeaker when asked', async () => {
  await start();
  await tap('Speaker');
  expect(screen.getByRole('button', { name: 'Speaker' }).getAttribute('aria-pressed')).toBe('true');
  act(() => phone.setSetting('airplaneMode.status', 'enabled'));
  expect(text('.rhea-empty')).toContain('Airplane mode is on');
});
