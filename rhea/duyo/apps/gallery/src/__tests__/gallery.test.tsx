import { pretendActivity, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open as show, settle, tap, text, texts } from '#kit/test/open.js';
import { act, fireEvent, screen } from '@testing-library/react';
import { mediaPack } from '#kit/media/index.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { galleryPack } from '../crop.js';
import { dragged, enhancement, matrix, middle, withExif } from '../edit.js';
import '../views/App.js';
import '../views/Open.js';

// jsdom draws no pictures. What is read out of them is said here; that it is right is tried on the phone.
vi.mock('#kit/media/pictures.js', async (original) => ({
  ...(await original<object>()),
  readPicture: async (file: File) => {
    if (file.size < 4) throw new Error('No picture');
    return { width: 4000, height: 3000, small: new Blob(['small']), iso: 200, exposure: 0.02 };
  },
}));
vi.mock('#kit/media/videos.js', () => ({ readVideo: async () => ({ width: 1920, height: 1080, length: 65, small: new Blob(['small']) }) }));

let phone: PretendPhone;
const put = (name: string, date: Date, type = 'image/jpeg') => phone.files.set(name, new File([`picture ${name}`], name, { type, lastModified: date.getTime() }));
beforeEach(async () => {
  URL.createObjectURL = () => 'blob:it';
  URL.revokeObjectURL = () => {};
  await new Promise((resolve) => (indexedDB.deleteDatabase('library-gallery').onsuccess = resolve));
  phone = pretendPhone();
  put('DCIM/100MZLLA/IMG_0001.jpg', new Date(2026, 10, 3, 12));
  put('DCIM/100MZLLA/IMG_0002.jpg', new Date(2026, 11, 24, 12));
  put('DCIM/100MZLLA/VID_0003.webm', new Date(2026, 11, 26, 12), 'video/webm');
  put('DCIM/100MZLLA/VID_0003.jpg', new Date(2026, 11, 26, 12));
  put('Movies/film.webm', new Date(2026, 11, 26, 12), 'video/webm');
});
let running: ReturnType<typeof show> | undefined;
afterEach(() => {
  running?.app.destroy();
  running = undefined;
});
const start = async (more = {}) => {
  const app = (running = show({ kind: 'Gallery.App', ...more }, mediaPack, galleryPack));
  await vi.waitFor(() => expect(document.querySelectorAll('.rhea-shelf-entry').length).toBeGreaterThan(0));
  await settle(300);
  return app;
};
const photo = (name: string) => act(async () => void fireEvent.click(document.querySelector(`[data-id$='${name}']`)!));
const ask = (activity: ReturnType<typeof pretendActivity>) => act(async () => phone.send('activity', activity));

describe('Gallery', () => {
  it('shows photos and the videos of the camera by month', async () => {
    await start();
    expect(texts('.rhea-shelf-title')).toEqual(['December 2026', 'November 2026']);
    expect([...document.querySelectorAll('.rhea-shelf-entry')].map((one) => one.getAttribute('data-id'))).toEqual(['DCIM/100MZLLA/VID_0003.webm', 'DCIM/100MZLLA/IMG_0002.jpg', 'DCIM/100MZLLA/IMG_0001.jpg']);
    expect(document.querySelectorAll('.rhea-shelf-mark').length).toBe(1);
  });

  it('says where photos come from when there are none, and opens the camera', async () => {
    phone.files.clear();
    running = show({ kind: 'Gallery.App' }, mediaPack, galleryPack);
    await vi.waitFor(() => screen.getByRole('button', { name: 'Go to Camera' }));
    expect(text('.rhea-empty-title')).toBe('No photos or videos');
    await tap('Go to Camera');
    expect(phone.activities).toEqual([{ name: 'record', data: { type: 'photos' } }]);
  });

  it('shows one, tells about it, and deletes it', async () => {
    await start();
    await photo('IMG_0002.jpg');
    expect(document.querySelectorAll('.rhea-pager-frame').length).toBe(3);
    await tap('Information');
    await settle(50);
    const facts = texts('.kit-facts, .rhea-item-title').join();
    expect(facts).toContain('Shutter speed');
    expect(texts('.rhea-item-detail')).toEqual(expect.arrayContaining(['IMG_0002.jpg', '4000 × 3000', '1/50 s', '200']));
    fireEvent.click([...document.querySelectorAll('[aria-label=Back]')].at(-1)!);
    await settle(350);
    await tap('Delete');
    fireEvent.click([...document.querySelectorAll('.rhea-dialog button, [role=dialog] button')].find((one) => one.textContent === 'Delete')!);
    await vi.waitFor(() => expect([...phone.files.keys()]).not.toContain('DCIM/100MZLLA/IMG_0002.jpg'));
    await settle(50);
    // The next one is there instead.
    expect(document.querySelector('.rhea-pager-frame[aria-hidden=false] img')!.getAttribute('src')).toBe('blob:it');
    expect(document.querySelectorAll('.rhea-pager-frame').length).toBe(2);
  });

  it('shares and deletes several', async () => {
    await start();
    phone.answerActivity = () => 'shared';
    fireEvent.contextMenu(document.querySelector("[data-id$='IMG_0001.jpg']")!);
    await photo('IMG_0002.jpg');
    expect(text('.rhea-header-title')).toBe('2 selected');
    await tap('Share');
    await settle(20);
    expect(phone.activities[0]).toMatchObject({ name: 'share', data: { type: 'image/*', number: 2, filenames: ['IMG_0001.jpg', 'IMG_0002.jpg'] } });
    expect(text('.rhea-header-title')).toBe('Gallery');
    await tap('Select');
    await photo('IMG_0001.jpg');
    await photo('VID_0003.webm');
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]!);
    await settle(20);
    expect(document.body.textContent).toContain('Delete 2 items?');
    fireEvent.click([...document.querySelectorAll('[role=dialog] button, .rhea-layer button')].find((one) => one.textContent === 'Delete')!);
    await vi.waitFor(() => expect([...phone.files.keys()].sort()).toEqual(['DCIM/100MZLLA/IMG_0002.jpg', 'DCIM/100MZLLA/VID_0003.jpg', 'Movies/film.webm']));
  });

  it('gives a whole photo to another app, and no videos', async () => {
    await start({ picking: true });
    const activity = pretendActivity('pick', { type: ['image/*', 'video/*'], nocrop: true });
    await ask(activity);
    expect(text('.rhea-header-title')).toBe('Select photo');
    expect(document.querySelectorAll('.rhea-shelf-entry').length).toBe(2);
    await photo('IMG_0001.jpg');
    await vi.waitFor(() => expect(activity.answered).toMatchObject({ type: 'image/jpeg', name: 'DCIM/100MZLLA/IMG_0001.jpg' }));
  });

  it('lets the user cut a photo for another app, or go back', async () => {
    await start({ picking: true });
    const activity = pretendActivity('pick', { type: 'image/*' });
    await ask(activity);
    await photo('IMG_0001.jpg');
    await vi.waitFor(() => expect(document.body.textContent).toContain('Crop photo'));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(activity.answered).toEqual(new Error('pick cancelled'));
  });
});

it('shows a picture of another app and keeps it', async () => {
  const activity = pretendActivity('open', { type: 'image/jpeg', blob: new Blob(['a picture'], { type: 'image/jpeg' }), filename: 'mail/lake.jpg', allowSave: true });
  phone.send('activity', activity);
  put('mail/lake.jpg', new Date());
  show({ kind: 'Gallery.Open' }, mediaPack);
  await settle(50);
  expect(text('.rhea-header-title')).toBe('lake.jpg');
  await tap('Save');
  await settle(20);
  expect([...phone.files.keys()]).toContain('mail/lake-1.jpg');
  await tap('Close');
  expect(activity.answered).toEqual({ saved: 'mail/lake-1.jpg' });
});

it('says so when it is no picture', async () => {
  phone.send('activity', pretendActivity('open', { type: 'image/jpeg', blob: new Blob(['no']), filename: 'x.jpg' }));
  show({ kind: 'Gallery.Open' }, mediaPack);
  await settle(50);
  expect(screen.getByText('No picture').closest('[hidden]')).toBeNull();
});

describe('editing', () => {
  it('cuts the largest part of a shape, and lets it be dragged', () => {
    expect(middle(1, { width: 4000, height: 3000 })).toEqual({ x: 0.125, y: 0, width: 0.75, height: 1 });
    expect(middle(16 / 9, { width: 900, height: 1200 }).width).toBe(1);
    const least = { width: 0.1, height: 0.1 };
    const part = { x: 0.2, y: 0.2, width: 0.5, height: 0.5 };
    expect(dragged(part, 'move', { x: 0.9, y: -0.9 }, 0, least)).toEqual({ ...part, x: 0.5, y: 0 });
    const wider = dragged(part, 'nw', { x: -0.5, y: 0.1 }, 0, least);
    expect([wider.x, wider.y, wider.width, wider.height].map((value) => Math.round(value * 100))).toEqual([0, 30, 70, 40]);
    // It keeps its shape, and stays inside.
    const kept = dragged(part, 'se', { x: 0.9, y: 0 }, 2, least);
    expect(kept.width / kept.height).toBeCloseTo(2);
    expect(kept.x + kept.width).toBeLessThanOrEqual(1);
  });

  it('knows the effects, and makes the most of the light', () => {
    expect(matrix('none')).toBeNull();
    expect(matrix('bluesteel')!.split(' ').map(Number)).toEqual([1, 0.25, 0.65, 0, 0, 0.1, 1, 0.65, 0, 0, 0.1, 0.25, 1, 0, 0.1, 0, 0, 0, 1, 0]);
    // From 64 to 191: twice as far apart.
    const grey = new Uint8ClampedArray(Array.from({ length: 400 }, (_, at) => (at % 4 === 3 ? 255 : 64 + ((at >> 2) % 100) * (127 / 99))));
    const [red] = enhancement(grey)!;
    expect(red!.slope).toBeGreaterThan(1.9);
    expect(red!.intercept).toBeLessThan(-0.4);
    expect(enhancement(new Uint8ClampedArray(400).fill(90))![0]).toEqual({ slope: 1, intercept: 0 });
  });

  it('keeps when a photo was taken, and stands it upright', async () => {
    const exif = [0xff, 0xe1, 0, 34, ...[...'Exif'].map((letter) => letter.charCodeAt(0)), 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
    const old = new Blob([new Uint8Array([0xff, 0xd8, ...exif, 0xff, 0xda, 0, 2])]);
    const made = await withExif(old, new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xda])], { type: 'image/jpeg' }));
    const bytes = [...new Uint8Array(await made.arrayBuffer())];
    expect(bytes.length).toBe(4 + 36);
    expect(bytes.slice(30, 32)).toEqual([0, 1]);
    expect(bytes.slice(-2)).toEqual([0xff, 0xda]);
  });
});
