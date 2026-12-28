import { kept } from '#kit/db.js';
import { mediaPack } from '#kit/media/index.js';
import { pretendActivity, pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { open as show, settle, tap, text } from '#kit/test/open.js';
import { playing } from '#kit/test/setup.js';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { musicPack, share } from '../parts.js';
import { albums, artists, byLetter, contains, playlist, type Song } from '../songs.js';
import '../views/App.js';
import '../views/Open.js';
import '../views/Pick.js';

vi.mock('#kit/media/pictures.js', async (original) => ({ ...(await original<object>()), openPicture: async () => ({ naturalWidth: 500, naturalHeight: 500 }), shrink: async () => new Blob(['small']) }));

const letters = (words: string) => [...new TextEncoder().encode(words)];
const frame = (name: string, words: string) => [...letters(name), 0, 0, 0, letters(words).length + 1, 0, 0, 3, ...letters(words)];
const tagged = (title: string, artist = '', album = '', track = '') => {
  const all = [...frame('TIT2', title), ...(artist ? frame('TPE1', artist) : []), ...(album ? frame('TALB', album) : []), ...(track ? frame('TRCK', track) : [])];
  return new Uint8Array([...letters('ID3'), 3, 0, 0, 0, 0, all.length >> 7, all.length & 127, ...all]);
};

let phone: PretendPhone;
let running: ReturnType<typeof show> | undefined;
let day = 0;
const put = (name: string, ...tags: Parameters<typeof tagged>) => phone.files.set(name, new File([tagged(...tags)], name, { type: 'audio/mpeg', lastModified: new Date(2026, 11, ++day).getTime() }));
beforeEach(async () => {
  URL.createObjectURL = (of) => `blob:${(of as File).name}`;
  URL.revokeObjectURL = () => {};
  HTMLMediaElement.prototype.canPlayType = (type) => (type === 'audio/amr' ? '' : 'maybe');
  await new Promise((resolve) => (indexedDB.deleteDatabase('library-music').onsuccess = resolve));
  await Promise.all([kept.set('music.shuffle', false), kept.set('music.repeat', 'off')]);
  phone = pretendPhone();
  day = 0;
  put('Music/north/2.mp3', 'Geese', 'The Skeins', 'Long Way North', '2');
  put('Music/north/1.mp3', 'Low Tide', 'The Skeins', 'Long Way North', '1/9');
  put('Music/Attic.mp3', 'Attic', 'Émile Voss', 'Rooms');
  phone.files.set('Music/unknown name.mp3', new File([new Uint8Array(200)], 'x', { type: 'audio/mpeg', lastModified: 1000 }));
  put('Ringtones/bell.mp3', 'Bell');
  phone.files.set('Music/old.amr', new File([new Uint8Array(200)], 'x', { type: 'audio/amr', lastModified: 1000 }));
});
afterEach(async () => {
  running?.app.destroy();
  running = undefined;
  await settle();
});
const start = async (kind = 'Music.App') => {
  running = show({ kind }, mediaPack, musicPack);
  await vi.waitFor(() => expect(document.querySelectorAll('.rhea-shelf-entry').length).toBeGreaterThan(1));
  await settle(300);
};
const tab = (name: string) => act(async () => void fireEvent.click(screen.getByRole('tab', { name })));
const row = (title: string) => act(async () => void fireEvent.click([...document.querySelectorAll('.rhea-shelf-entry')].reverse().find((one) => one.querySelector('.rhea-item-title')?.textContent === title && !one.closest('[style*="display: none"]'))!));
const sound = () => [...playing][0] as HTMLAudioElement | undefined;
const visible = (selector: string) => [...document.querySelectorAll(selector)].filter((one) => !one.closest('[style*="display: none"]')).map((one) => one.textContent);

describe('Music', () => {
  it('has albums, artists and songs in order, without ringtones and what cannot be played', async () => {
    await start();
    // The newest album is first at home.
    expect(visible('.rhea-shelf-entry .rhea-item-title')).toEqual(['Rooms', 'Long Way North', 'Unknown album']);
    await tab('Artists');
    expect(visible('.rhea-shelf-title')).toEqual(['E', 'T', 'U']);
    expect(visible('.rhea-shelf-entry .rhea-item-detail')).toEqual(['1 song', '2 songs', '1 song']);
    await tab('Songs');
    expect(visible('.rhea-shelf-entry .rhea-item-title')).toEqual(['Attic', 'Geese', 'Low Tide', 'unknown name']);
  });

  it('plays an album from the song that was chosen, and goes on', async () => {
    await start();
    await row('Long Way North');
    await settle(50);
    expect(visible('.rhea-panel .rhea-shelf-entry .rhea-item-title')).toEqual(['Low Tide', 'Geese']);
    await row('Low Tide');
    await settle(50);
    expect(sound()!.src).toContain('north/1.mp3');
    expect(sound()).toHaveProperty('mozAudioChannelType', 'content');
    expect(text('.music-title')).toBe('Low Tide');
    expect(text('.music-by')).toBe('The Skeins – Long Way North');
    const audio = sound()!;
    fireEvent.play(audio);
    await settle();
    expect(phone.awake).toEqual(['cpu']);
    expect(screen.getAllByRole('button', { name: 'Pause' }).length).toBeGreaterThan(0);
    fireEvent.ended(audio);
    await settle(30);
    expect(audio.src).toContain('north/2.mp3');
    // After the last one it waits at the first, as nothing repeats.
    playing.clear();
    fireEvent.ended(audio);
    await settle(30);
    expect(text('.music-title')).toBe('Low Tide');
    expect(sound()).toBeUndefined();
    await tap('Repeat: off');
    fireEvent.ended(audio);
    await settle(30);
    fireEvent.ended(audio);
    await settle(30);
    expect(text('.music-title')).toBe('Low Tide');
    expect(sound()).toBe(audio);
    await tap('Repeat: all songs');
    await tap('Repeat: this song');
  });

  it('keeps stars and counts, and makes lists of them', async () => {
    await start();
    await tab('Songs');
    await row('Geese');
    await settle(50);
    await tap('4 of 5 stars');
    fireEvent.ended(sound()!);
    await settle(50);
    await tap('Back');
    await settle(350);
    await tab('Playlists');
    await act(async () => void fireEvent.click(screen.getByText('Highest rated')));
    await settle(50);
    expect(visible('.rhea-panel .rhea-shelf-entry')).toEqual(['GeeseThe Skeins4 ★']);
    await tap('Back');
    await settle(350);
    await act(async () => void fireEvent.click(screen.getByText('Most played')));
    await settle(50);
    expect(visible('.rhea-panel .rhea-shelf-entry')).toEqual(['GeeseThe Skeins1×']);
  });

  it('finds artists, albums and songs, however they are written', async () => {
    await start();
    await act(async () => void fireEvent.click(document.querySelector('.rhea-header-title')!));
    const find = async (words: string) => {
      fireEvent.input(document.querySelector('input[type=search]')!, { target: { value: words } });
      await settle();
    };
    await find('emile');
    expect(visible('.rhea-shelf-title')).toEqual(['Artists', 'Songs']);
    await find('nothing of this');
    expect(visible('.rhea-empty-title')).toEqual(['No music found']);
    await find('tide');
    await row('Low Tide');
    await settle(50);
    expect(sound()!.src).toContain('north/1.mp3');
  });

  it('is shown and played from the tray', async () => {
    await start();
    const tray = phone.ports['mediacomms']!;
    await act(async () => tray.say({ command: 'playpause' }));
    await settle(50);
    // Nothing was chosen: any song will do.
    expect(sound()).toBeDefined();
    fireEvent.play(sound()!);
    await settle();
    expect(tray.sent.some((one) => (one as { type: string }).type === 'nowplaying')).toBe(true);
    expect(tray.sent.at(-1)).toMatchObject({ type: 'status', data: { playStatus: 'PLAYING' } });
    const before = sound()!.src;
    await act(async () => tray.say({ command: 'nexttrack' }));
    await settle(50);
    expect(sound()!.src).not.toBe(before);
    await act(async () => tray.say({ command: 'pause' }));
    expect(sound()).toBeUndefined();
  });

  it('leaves out what is broken, and says so', async () => {
    await start();
    await tab('Songs');
    await row('Geese');
    await settle(50);
    fireEvent.error(sound()!);
    await settle(50);
    expect(text('.rhea-toast')).toContain('Geese cannot be played.');
    expect(sound()!.src).toContain('north/1.mp3');
  });

  it('takes over the stars that the old Music kept', async () => {
    await new Promise<void>((resolve) => {
      const request = indexedDB.open('MediaDB/music/', 6);
      request.onupgradeneeded = () => request.result.createObjectStore('files', { keyPath: 'name' }).put({ name: 'Music/Attic.mp3', metadata: { rated: 5, played: 7 } });
      request.onsuccess = () => (request.result.close(), resolve());
    });
    await start();
    await tab('Playlists');
    await act(async () => void fireEvent.click(screen.getByText('Highest rated')));
    await settle(50);
    expect(visible('.rhea-panel .rhea-shelf-entry')).toEqual(['AtticÉmile Voss5 ★']);
  });

  it('says what to do when there are no songs', async () => {
    phone.files.clear();
    running = show({ kind: 'Music.App' }, mediaPack, musicPack);
    await vi.waitFor(() => expect(visible('.rhea-empty-title')).toEqual(['Add songs to get started']));
  });
});

it('gives a song to another app', async () => {
  const activity = pretendActivity('pick', { type: 'audio/*' });
  phone.send('activity', activity);
  await start('Music.Pick');
  expect(screen.getByRole('button', { name: 'Done' })).toHaveProperty('disabled', true);
  await row('Geese');
  await settle(30);
  expect(sound()!.src).toContain('north/2.mp3');
  await tap('Done');
  await settle(30);
  expect(sound()).toBeUndefined();
  expect(activity.answered).toMatchObject({ type: 'audio/mpeg', name: 'Geese', metadata: { artist: 'The Skeins' } });
});

it('plays a song of another app, and keeps it', async () => {
  const activity = pretendActivity('open', { type: 'audio/mpeg', blob: new File([tagged('Lake', 'Ines')], 'x', { type: 'audio/mpeg' }), filename: 'mail/lake.mp3', allowSave: true });
  phone.send('activity', activity);
  running = show({ kind: 'Music.Open' }, mediaPack, musicPack);
  await settle(50);
  expect(text('.music-title')).toBe('Lake');
  expect(text('.music-by')).toBe('Ines');
  expect(sound()).toBeDefined();
  expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  await tap('Save');
  await settle(30);
  expect([...phone.files.keys()]).toContain('mail/lake.mp3');
  await tap('Close');
  expect(activity.answered).toEqual({ saved: 'mail/lake.mp3' });
});

it('puts songs together that belong together', () => {
  const song = (name: string, info: object, date = 0) => ({ name, date, info: { title: name, ...info } }) as Song;
  const mixed = [song('a/1', { album: 'Hits', artist: 'A', track: 2 }), song('a/2', { album: 'Hits', artist: 'B', track: 1 }), song('b/1', { album: 'Hits', artist: 'C' })];
  expect(albums(mixed).map(({ artist, songs }) => [artist, songs.map(({ name }) => name)])).toEqual([['Various artists', ['a/2', 'a/1']], ['C', ['b/1']]]);
  expect(albums([song('a/1', { album: 'Two', albumArtist: 'X', disc: 2 }), song('b/1', { album: 'two', albumArtist: 'x', disc: 1 })]).map(({ songs }) => songs.length)).toEqual([2]);
  expect(artists([song('1', { artist: 'Zoë' }), song('2', { artist: 'zoe' }), song('3', {})]).map(({ name, songs }) => [name, songs.length])).toEqual([['Unknown artist', 1], ['Zoë', 2]]);
  expect(byLetter(['Émile', '9 lives', 'Zoo'], (one) => one, (one) => ({ id: one })).map(({ title }) => title)).toEqual(['E', '#', 'Z']);
  expect(contains('emi vo', 'Émile', 'Voss')).toBe(true);
  expect(playlist('least', [song('b', { played: 2 }), song('a', {})]).map(({ name }) => name)).toEqual(['a', 'b']);
});

it('knows where on the ring a finger is', () => {
  expect([[0, -1], [1, 0], [0, 1], [-1, 0]].map(([x, y]) => share(x!, y!))).toEqual([0, 0.25, 0.5, 0.75]);
});
