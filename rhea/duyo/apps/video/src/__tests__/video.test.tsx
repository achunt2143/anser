import { mediaPack } from '#kit/media/index.js';
import { pretendActivity, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open as show, settle, tap, text, texts } from '#kit/test/open.js';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import '../views/App.js';
import '../views/View.js';

vi.mock('#kit/media/videos.js', () => ({ readVideo: async () => ({ width: 1920, height: 1080, length: 65, small: new Blob(['small']) }) }));

let phone: PretendPhone;
let running: ReturnType<typeof show> | undefined;
beforeEach(async () => {
  URL.createObjectURL = (of) => `blob:${(of as File).name ?? (of as Blob).type}`;
  URL.revokeObjectURL = () => {};
  HTMLMediaElement.prototype.load = () => {};
  await new Promise((resolve) => (indexedDB.deleteDatabase('library-video').onsuccess = resolve));
  phone = pretendPhone();
  const put = (name: string, day: number) => phone.files.set(name, new File([`film ${name}`], name, { type: 'video/webm', lastModified: new Date(2026, 11, day, 12).getTime() }));
  put('Movies/Regatta.webm', 20);
  put('DCIM/100MZLLA/VID_0001.webm', 24);
});
afterEach(() => {
  running?.app.destroy();
  running = undefined;
});
const start = async (more = {}) => {
  running = show({ kind: 'Video.App', ...more }, mediaPack);
  await vi.waitFor(() => expect(document.querySelectorAll('.rhea-shelf-entry').length).toBe(2));
  await settle(20);
};
const film = (name: string) => act(async () => void fireEvent.click(document.querySelector(`[data-id$='${name}']`)!));
const video = () => document.querySelector('video')!;

it('lists videos by month, and marks those that were not seen', async () => {
  await start();
  expect(texts('.rhea-shelf-title')).toEqual(['December 2026']);
  expect(texts('.rhea-shelf-entry .rhea-item-title')).toEqual(['VID_0001', 'Regatta']);
  expect(text('.rhea-shelf-entry .rhea-item-detail')).toBe('1:05 · 32 B');
  // The user filmed the other one.
  expect(document.querySelector('.rhea-shelf-fresh')!.closest('.rhea-shelf-entry')!.textContent).toContain('Regatta');
});

it('plays one, and goes on where it was left', async () => {
  phone.files.set('Movies/Regatta.vtt', new Blob(['WEBVTT'], { type: 'text/vtt' }));
  await start();
  await film('Regatta.webm');
  await vi.waitFor(() => expect(video().getAttribute('src')).toBe('blob:Movies/Regatta.webm'));
  expect(document.querySelector('track')).not.toBeNull();
  Object.defineProperty(video(), 'duration', { value: 65, configurable: true });
  fireEvent.loadedMetadata(video());
  expect((video() as unknown as { mozAudioChannelType?: string }).mozAudioChannelType).toBe('content');
  await settle(20);
  expect(video().paused).toBe(false);
  fireEvent.play(video());
  expect(phone.awake).toEqual(['screen']);
  video().currentTime = 21;
  await tap('Pause');
  fireEvent.pause(video());
  expect(phone.awake).toEqual([]);
  await tap('Back');
  await settle(350);
  expect(document.querySelector('video')).toBeNull();
  expect(document.querySelector('.rhea-shelf-fresh')).toBeNull();
  await film('Regatta.webm');
  await vi.waitFor(() => expect(video()).not.toBeNull());
  Object.defineProperty(video(), 'duration', { value: 65, configurable: true });
  fireEvent.loadedMetadata(video());
  expect((video() as unknown as { mozAudioChannelType?: string }).mozAudioChannelType).toBe('content');
  expect(video().currentTime).toBe(21);
  // Ten seconds on with a tap.
  const arrow = screen.getByRole('button', { name: 'Forward 10 seconds' });
  fireEvent.pointerDown(arrow);
  fireEvent.pointerUp(arrow);
  expect(video().currentTime).toBe(31);
});

it('says so when it cannot be played', async () => {
  await start();
  await film('Regatta.webm');
  await vi.waitFor(() => expect(video()).not.toBeNull());
  Object.defineProperty(video(), 'error', { value: { code: 4 }, configurable: true });
  fireEvent.error(video());
  await settle();
  expect(screen.getByText('This phone cannot play this kind of video.')).toBeTruthy();
});

it('tells about one, and shares and deletes several', async () => {
  await start();
  phone.answerActivity = () => 'shared';
  await act(async () => void fireEvent.contextMenu(document.querySelector("[data-id$='Regatta.webm']")!));
  await tap('Information');
  await settle(50);
  expect(texts('.rhea-list .rhea-item-detail')).toEqual(expect.arrayContaining(['Regatta.webm', '1:05', 'video/webm', '1920 × 1080']));
  await tap('Back');
  await settle(350);
  await film('VID_0001.webm');
  expect(screen.getByRole('button', { name: 'Information' })).toHaveProperty('disabled', true);
  await tap('Share');
  await settle(20);
  expect(phone.activities[0]).toMatchObject({ name: 'share', data: { type: 'video/*', number: 2 } });
  await tap('Select');
  await film('VID_0001.webm');
  await tap('Delete');
  await act(async () => void fireEvent.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!));
  await vi.waitFor(() => expect([...phone.files.keys()]).toEqual(['Movies/Regatta.webm']));
});

it('gives one to another app', async () => {
  await start({ picking: true });
  const activity = pretendActivity('pick', { type: 'video/*' });
  await act(async () => phone.send('activity', activity));
  await film('Regatta.webm');
  await vi.waitFor(() => screen.getByRole('button', { name: 'Done' }));
  await tap('Done');
  await settle(20);
  expect(activity.answered).toMatchObject({ type: 'video/webm', name: 'Movies/Regatta.webm' });
});

it('plays a video of another app, and keeps it', async () => {
  const activity = pretendActivity('open', { type: 'video/webm', blob: new Blob(['film'], { type: 'video/webm' }), filename: 'mail/Lake.webm', allowSave: true });
  phone.send('activity', activity);
  running = show({ kind: 'Video.View' }, mediaPack);
  await settle(20);
  expect(text('.rhea-header-title')).toBe('Lake');
  await tap('Save');
  await settle(20);
  expect([...phone.files.keys()]).toContain('mail/Lake.webm');
  await tap('Back');
  expect(activity.answered).toEqual({ saved: 'mail/Lake.webm' });
});

it('plays one of the web, which cannot be kept', async () => {
  phone.send('activity', pretendActivity('view', { type: 'video/webm', url: 'https://example.org/films/Harbour.webm?x=1' }));
  running = show({ kind: 'Video.View' }, mediaPack);
  await settle(20);
  expect(text('.rhea-header-title')).toBe('Harbour');
  expect(video().getAttribute('src')).toBe('https://example.org/films/Harbour.webm?x=1');
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
});
