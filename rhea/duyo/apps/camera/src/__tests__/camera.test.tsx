import { kept } from '#kit/db.js';
import { mediaPack } from '#kit/media/index.js';
import { pretendActivity, pretendPhone, pretendPort, type PretendPhone } from '#kit/pretend.js';
import { open as show, settle, tap, text } from '#kit/test/open.js';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cameraPack } from '../finder.js';
import { heldAs } from '../held.js';
import { sizeLabel } from '../lens.js';
import { nextName } from '../names.js';
import { pretendCameras, type PretendCamera } from '../pretend.js';
import '../views/App.js';

vi.mock('#kit/media/pictures.js', async (original) => ({ ...(await original<object>()), readPicture: async () => ({ width: 3456, height: 4608, small: new Blob(['small']) }) }));
vi.mock('#kit/media/videos.js', () => ({ readVideo: async () => ({ width: 1080, height: 1920, length: 3, small: new Blob(['small']) }) }));
vi.mock('#kit/media/drawn.js', async (original) => ({ ...(await original<object>()), drawn: async (_file: Blob, how: object) => Object.assign(new Blob(['drawn'], { type: 'image/jpeg' }), { how }) }));

let phone: PretendPhone;
let cameras: PretendCamera[];
let running: ReturnType<typeof show> | undefined;
beforeEach(async () => {
  URL.createObjectURL = () => 'blob:one';
  URL.revokeObjectURL = () => {};
  vi.stubGlobal('MediaRecorder', { isTypeSupported: () => false });
  // jsdom says so when a page is asked to draw.
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  phone = pretendPhone();
  cameras = pretendCameras();
  await Promise.all([kept.set('dcf_key', { file: 7, dir: 100 }), kept.set('camera.options', {})]);
});
afterEach(async () => {
  running?.app.destroy();
  running = undefined;
  await settle();
  vi.unstubAllGlobals();
});
const start = async (more: object = {}) => {
  running = show({ kind: 'Camera.App', ...more }, mediaPack, cameraPack);
  await vi.waitFor(() => expect(document.querySelector('.camera-shutter')).toHaveProperty('disabled', false));
};
const now = () => cameras.at(-1)!;
const asked = (what: string) => now().asked.filter(([name]) => name === what).map(([, how]) => how);
const names = () => [...phone.files.keys()].sort();
const seen = async (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  await settle();
};
const motion = (x: number, y: number, z = 0) => window.dispatchEvent(Object.assign(new Event('devicemotion'), { accelerationIncludingGravity: { x, y, z } }));

describe('Camera', () => {
  it('takes photos and counts on where it was', async () => {
    phone.files.set('DCIM/100MZLLA/IMG_0008.jpg', new Blob(['old']));
    await start();
    expect(document.querySelector('button.camera-last')).toBeNull();
    await tap('Take photo');
    await settle(20);
    await tap('Take photo');
    await settle(20);
    // 8 was there already.
    expect(names()).toEqual(['DCIM/100MZLLA/IMG_0007.jpg', 'DCIM/100MZLLA/IMG_0008.jpg', 'DCIM/100MZLLA/IMG_0009.jpg']);
    expect(asked('photo')[0]).toEqual({ rotation: 0, pictureSize: { width: 4608, height: 3456 } });
    expect(document.querySelectorAll('.camera-blink')).toHaveLength(1);
    await tap('Last photo');
    await settle(50);
    expect(text('.camera-taken .rhea-header-title')).toBe('1/2');
    await tap('Delete');
    await act(async () => void fireEvent.click([...document.querySelectorAll('.rhea-dialog button, [role=dialog] button')].find((one) => one.textContent === 'Delete')!));
    await settle(20);
    expect(names()).toEqual(['DCIM/100MZLLA/IMG_0007.jpg', 'DCIM/100MZLLA/IMG_0008.jpg']);
    await tap('Gallery');
    expect(phone.activities.at(-1)).toMatchObject({ name: 'browse', data: { type: 'photos' } });
  });

  it('records a video, with the screen awake, and stops when it is left', async () => {
    await start();
    await tap('Video camera');
    await tap('Record video');
    await settle(20);
    expect(phone.awake).toEqual(['screen']);
    expect(text('.camera-clock')).toBe('0:00');
    expect((asked('record')[0] as { maxFileSizeBytes: number }).maxFileSizeBytes).toBe(4e9);
    await tap('Stop');
    await settle(20);
    expect(names()).toEqual(['DCIM/100MZLLA/VID_0007.webm']);
    expect(phone.awake).toEqual([]);
    expect(screen.getByRole('button', { name: 'Last video' })).toBeDefined();
    await tap('Record video');
    await settle(20);
    await seen('hidden');
    await settle(20);
    expect(asked('release')).toHaveLength(1);
    expect(names()).toHaveLength(2);
    await seen('visible');
    expect(cameras).toHaveLength(2);
  });

  it('takes nothing while the camera changes to another size', async () => {
    await start();
    const waiting: (() => void)[] = [];
    now().setConfiguration = () => new Promise<void>((done) => waiting.push(done));
    const shutter = () => document.querySelector('.camera-shutter') as HTMLButtonElement;
    await tap('Video camera');
    expect(shutter().disabled).toBe(true);
    // Something else is chosen meanwhile: the last one counts.
    await tap('Light: off');
    await settle();
    expect(waiting).toHaveLength(2);
    await act(async () => waiting[0]!());
    await settle();
    expect(shutter().disabled).toBe(true);
    await act(async () => waiting[1]!());
    await settle();
    expect(shutter().disabled).toBe(false);
  });

  it('says when a video cannot be kept', async () => {
    await start();
    await tap('Video camera');
    await tap('Record video');
    await settle(20);
    now().breaks('MediaRecorderFailed');
    now().breaks('Stopped');
    await settle(20);
    expect(text('.rhea-toast')).toBe('The video could not be saved.');
    expect(document.querySelector('button.camera-last')).toBeNull();
    expect(screen.getByRole('button', { name: 'Record video' })).toHaveProperty('disabled', false);
  });

  it('has a flash, HDR and a light, which go together where they can', async () => {
    await start();
    expect(asked('set').at(-1)).toMatchObject({ flash: 'auto', scene: 'auto', mode: 'picture' });
    await tap('Flash: automatic');
    expect(asked('set').at(-1)).toMatchObject({ flash: 'on' });
    await tap('Options');
    await settle(50);
    await act(async () => void fireEvent.click(screen.getByRole('switch', { name: /HDR/ })));
    await settle();
    expect(asked('set').at(-1)).toMatchObject({ flash: 'off', scene: 'hdr' });
    expect(await kept.get('camera.options', {})).toMatchObject({ hdr: true, flash: 'on' });
    await tap('Back');
    await settle(350);
    await tap('Flash: off');
    expect(asked('set').at(-1)).toMatchObject({ flash: 'auto', scene: 'auto' });
    await tap('Video camera');
    await tap('Light: off');
    expect(asked('set').at(-1)).toMatchObject({ flash: 'torch', mode: 'video' });
    await tap('Front camera');
    await settle(20);
    expect(now().name).toBe('front');
    expect(cameras[0]!.asked.at(-1)).toEqual(['release']);
    expect(asked('set').at(-1)).toMatchObject({ flash: 'off', pictureSize: { width: 4608, height: 2592 } });
    expect(document.querySelector('video')!.dataset['mirrored']).toBe('true');
  });

  it('waits before a photo, unless it is told not to', async () => {
    await start();
    await tap('Options');
    await settle(50);
    await tap(/Self-timer/);
    await settle(50);
    await act(async () => void fireEvent.click(screen.getByText('2 seconds')));
    await settle(50);
    await tap('Back');
    await settle(350);
    await tap('Take photo');
    expect(text('.camera-count')).toBe('2');
    await tap('Cancel');
    await settle(1100);
    expect(names()).toEqual([]);
    await tap('Take photo');
    await settle(1100);
    expect(text('.camera-count')).toBe('1');
    await settle(1100);
    expect(names()).toHaveLength(1);
  });

  it('turns with the phone', async () => {
    await start();
    motion(-9.8, 0);
    await settle(20);
    expect(document.querySelector<HTMLElement>('.camera')!.dataset['turn']).toBe('-90');
    await tap('Take photo');
    await settle(20);
    expect(asked('photo')[0]).toMatchObject({ rotation: 90 });
    await tap('Front camera');
    await settle(20);
    await tap('Take photo');
    expect(asked('photo')[0]).toMatchObject({ rotation: 270 });
    motion(0, 9.8);
    motion(9.8, 0);
    await settle(350);
    expect(document.querySelector<HTMLElement>('.camera')!.dataset['turn']).toBe('90');
    motion(0, -9.8);
    await settle(350);
    expect(document.querySelector<HTMLElement>('.camera')!.dataset['turn']).toBe('180');
  });

  it('makes sharp what is tapped, and comes nearer with two fingers', async () => {
    await start();
    const finder = document.querySelector('.camera-finder')!;
    finder.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 640 }) as DOMRect;
    const finger = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', pointerId: number, clientX: number, clientY: number) => {
      const event = Object.assign(new MouseEvent(type.toLowerCase(), { bubbles: true, clientX, clientY }), { pointerId });
      act(() => void finder.dispatchEvent(event));
    };
    finger('pointerDown', 1, 90, 480);
    finger('pointerUp', 1, 90, 480);
    expect(document.querySelector('.camera-spot')).toMatchObject({ dataset: { state: 'looking' } });
    await settle(40);
    expect(asked('areas')).toEqual([{ left: -650, right: -350, top: 350, bottom: 650, weight: 1 }]);
    expect(document.querySelector('.camera-spot')).toMatchObject({ dataset: { state: 'sharp' } });
    finger('pointerDown', 1, 100, 300);
    finger('pointerDown', 2, 200, 300);
    finger('pointerMove', 2, 300, 300);
    expect(now().zoom).toBe(2);
    expect(text('.camera-signs')).toContain('2.0×');
    finger('pointerUp', 2, 300, 300);
    finger('pointerUp', 1, 100, 300);
    await settle(40);
    expect(asked('areas')).toHaveLength(1);
  });

  it('takes a photo with the volume buttons, one for each press', async () => {
    const port = pretendPort();
    phone.send('connection', { keyword: 'volume-keys', port });
    await start();
    await act(async () => port.say({}));
    await settle(20);
    await act(async () => port.say({}));
    await settle(20);
    expect(names()).toHaveLength(1);
  });

  it('says when there is no room, and when the camera does not open', async () => {
    await start();
    const storage = (navigator as unknown as { getDeviceStorage(kind: string): { freeSpace: unknown } }).getDeviceStorage('pictures');
    storage.freeSpace = () => Promise.resolve(1000);
    await tap('Take photo');
    await settle(20);
    expect(text('.rhea-toast')).toContain('no room left');
    expect(names()).toEqual([]);
    now().dispatchEvent(new Event('close'));
    await settle();
    expect(text('.rhea-empty-title')).toBe('The camera does not open');
    (navigator as unknown as { mozCameras: { getCamera: unknown } }).mozCameras.getCamera = () => Promise.reject(new DOMException('No device', 'NotFoundError'));
    await seen('hidden');
    await seen('visible');
    expect(text('.rhea-empty-title')).toBe('No camera');
  });

  it('starts anew when a photo fails', async () => {
    await start();
    now().takePicture = () => Promise.reject(new Error('AbortError'));
    await tap('Take photo');
    await settle(20);
    expect(text('.rhea-toast')).toBe('The photo could not be taken.');
    expect(cameras).toHaveLength(2);
    await tap('Take photo');
    await settle(20);
    expect(names()).toEqual(['DCIM/100MZLLA/IMG_0007.jpg']);
  });

  it('is opened for videos by another app', async () => {
    phone.send('activity', pretendActivity('record', { type: 'videos' }));
    await start();
    expect(screen.getByRole('button', { name: 'Record video' })).toBeDefined();
  });

  it('gives a photo to another app, once it is good', async () => {
    const activity = pretendActivity('pick', { type: ['image/*'], width: 300, height: 300 });
    phone.send('activity', activity);
    await start({ picking: true });
    expect(screen.getByRole('button', { name: 'Video camera' })).toHaveProperty('disabled', true);
    await tap('Take photo');
    await settle(80);
    await tap('Retake');
    await settle(350);
    expect(names()).toEqual([]);
    await tap('Take photo');
    await settle(80);
    await tap('Select');
    await settle(20);
    expect(activity.answered).toMatchObject({ type: 'image/jpeg', name: 'DCIM/100MZLLA/IMG_0008.jpg' });
    expect((activity.answered as { blob: { how: object } }).blob.how).toMatchObject({ size: { width: 300, height: 300 }, part: { x: 0, width: 1, height: 0.75 } });
  });

  it('gives a video with a picture of it', async () => {
    const activity = pretendActivity('pick', { type: ['video/*'], maxFileSizeBytes: 300_000 });
    phone.send('activity', activity);
    await start({ picking: true });
    await tap('Record video');
    await settle(20);
    expect(asked('record')).toMatchObject([{ maxFileSizeBytes: 300_000, createPoster: true }]);
    await tap('Stop');
    await settle(80);
    await tap('Select');
    await settle(20);
    expect(activity.answered).toMatchObject({ type: 'video/webm' });
    expect((activity.answered as { poster: unknown }).poster).toBeInstanceOf(Blob);
  });
});

it('knows how the phone is held', () => {
  expect([heldAs(0, 9.8, 0), heldAs(-9.8, 0, 0), heldAs(0, -9.8, 0), heldAs(9.8, 0, 0), heldAs(0, 1, 9.7), heldAs(9, 9, 9)]).toEqual([0, 90, 180, 270, null, null]);
});

it('names sizes, and goes on to the next folder after 9999', async () => {
  expect([sizeLabel({ width: 4608, height: 3456 }), sizeLabel({ width: 1920, height: 1080 }), sizeLabel({ width: 640, height: 480 }), sizeLabel({ width: 1000, height: 700 })]).toEqual(['16 MP, 4:3', '2 MP, 16:9', '0.3 MP, 4:3', '0.7 MP']);
  await kept.set('dcf_key', { file: 9999, dir: 100 });
  expect([await nextName('pictures', 'jpg'), await nextName('videos', 'webm')]).toEqual(['DCIM/100MZLLA/IMG_9999.jpg', 'DCIM/101MZLLA/VID_0001.webm']);
});
