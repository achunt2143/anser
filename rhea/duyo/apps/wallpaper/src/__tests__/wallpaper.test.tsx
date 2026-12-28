import { act, fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { pretendActivity, pretendPhone } from '#kit/pretend.js';
import { open, settle, tap } from '#kit/test/open.js';

import { cover, moved, wallpaperPack } from '../frame.js';
import '../views/Pick.js';
import '../views/Share.js';
import { WALLPAPERS } from '../wallpapers.js';

const picture = new Blob(['x'], { type: 'image/jpeg' });

it('gives the picture that is tapped', async () => {
  const phone = pretendPhone();
  vi.stubGlobal('fetch', async () => ({ blob: async () => picture }));
  const activity = pretendActivity('pick', { type: 'wallpaper' });
  const { runtime } = open({ kind: 'Wallpaper.Pick' });
  phone.send('activity', activity);
  await settle();
  expect([WALLPAPERS.length, document.querySelectorAll('img').length, runtime.diagnostics]).toEqual([43, 43, []]);
  fireEvent.click(document.querySelectorAll('.rhea-picture')[1]!);
  await settle();
  expect(activity.answered).toMatchObject({ type: 'image/jpeg', blob: picture, name: expect.stringContaining('FX_Bolt') });
  vi.unstubAllGlobals();
});

it('covers the screen, and is not moved past its edges', () => {
  const screen = { width: 300, height: 600 };
  const wide = cover({ width: 2000, height: 1000 }, screen);
  expect(wide).toEqual({ width: 1200, height: 600, x: -450, y: 0 });
  expect([moved(wide, { x: 100, y: 50 }, screen), moved(wide, { x: 1000, y: 0 }, screen), moved(wide, { x: -1000, y: 0 }, screen)].map(({ x, y }) => [x, y])).toEqual([[-350, 0], [0, 0], [-900, 0]]);
});

it('sets the part that shows, or gives up on what is no picture', async () => {
  URL.createObjectURL = () => 'blob:picture';
  URL.revokeObjectURL = () => {};
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: vi.fn() })) as never;
  HTMLCanvasElement.prototype.toBlob = function (done) {
    done(picture);
  };
  const phone = pretendPhone();
  const activity = pretendActivity('setwallpaper', { blobs: [picture] });
  open({ kind: 'Wallpaper.Share' }, wallpaperPack);
  phone.send('activity', activity);
  await settle();
  expect(screen.getByRole('button', { name: 'Set' }).hasAttribute('disabled')).toBe(true);
  Object.defineProperties(HTMLImageElement.prototype, { naturalWidth: { value: 900 }, naturalHeight: { value: 900 } });
  act(() => void fireEvent.load(document.querySelector('img')!));
  await tap('Set');
  await settle();
  expect([activity.answered, phone.settings['wallpaper.image']]).toEqual(['shared', picture]);
  act(() => void fireEvent.error(document.querySelector('img')!));
  expect(String(activity.answered)).toBe('Error: Could not set wallpaper');
});
