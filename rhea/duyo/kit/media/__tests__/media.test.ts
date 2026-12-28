import { ALL, enough } from '../drawn.js';
import { pretendPhone, type PretendPhone } from '#kit/pretend.js';
import { settle } from '#kit/test/open.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { byMonth, lengthText, library, plainName, type Library } from '../library.js';
import { exif, jpegSize } from '../pictures.js';
import { remote, type Wish } from '../remote.js';
import { lines } from '../shelf.js';
import { tagsOf } from '../tags.js';
import { around, fit, inside } from '../zoom.js';

const text = (letters: string) => [...letters].map((letter) => letter.charCodeAt(0));
const big = (value: number, bytes = 4) => Array.from({ length: bytes }, (_, at) => (value >>> (8 * (bytes - 1 - at))) & 255);
const little = (value: number, bytes = 4) => big(value, bytes).reverse();
const blob = (...parts: number[][]) => new Blob([new Uint8Array(parts.flat())]);
const png = [0x89, 0x50, 0x4e, 0x47, ...Array<number>(80).fill(7)];

describe('library', () => {
  let phone: PretendPhone;
  let songs: Library<{ words: string; played?: number }>;
  let read: ReturnType<typeof vi.fn>;
  let round = 0;
  const open = (name = `test-${++round}`) => {
    read = vi.fn(async (file: File) => ((await file.text()) === 'broken' ? null : { words: await file.text() })) as never;
    return (songs = library({ name, version: 1, kinds: ['music'], read: read as never }));
  };
  const put = (name: string, words: string, date: number) => phone.files.set(name, new File([words], name, { lastModified: date }));
  const names = () => songs.items.map(({ name }) => name);
  beforeEach(() => void (phone = pretendPhone()));
  afterEach(() => songs.close());

  it('reads what is there, the newest first, and leaves broken files out', async () => {
    put('music/old.mp3', 'old', 1000);
    put('music/new.mp3', 'new', 3000);
    put('music/bad.mp3', 'broken', 2000);
    put('pictures/no.jpg', 'no song', 2000);
    open();
    expect(songs.state).toBe('starting');
    await vi.waitFor(() => expect(songs.state).toBe('ready'));
    expect(names()).toEqual(['music/new.mp3', 'music/old.mp3']);
    expect(read.mock.calls.map(([file]) => (file as File).name)).toEqual(['music/new.mp3', 'music/bad.mp3', 'music/old.mp3']);
  });

  it('remembers what it read, and what the app added to it', async () => {
    put('music/a.mp3', 'a', 1000);
    put('music/bad.mp3', 'broken', 2000);
    open('kept');
    await vi.waitFor(() => expect(songs.state).toBe('ready'));
    songs.update('music/a.mp3', { played: 3 });
    await settle(20);
    songs.close();
    phone.files.delete('music/bad.mp3');
    put('music/b.mp3', 'b', 500);
    open('kept');
    await vi.waitFor(() => expect(songs.state).toBe('ready'));
    expect(read).toHaveBeenCalledTimes(1);
    expect(songs.get('music/a.mp3')!.info).toEqual({ words: 'a', played: 3 });
    expect(names()).toEqual(['music/a.mp3', 'music/b.mp3']);
  });

  it('follows files that come and go, and tells of it', async () => {
    open();
    await vi.waitFor(() => expect(songs.state).toBe('ready'));
    const heard = vi.fn();
    songs.watch(heard);
    const place = (navigator as unknown as { getDeviceStorage(kind: string): { addNamed(blob: Blob, name: string): unknown } }).getDeviceStorage('music');
    place.addNamed(new Blob(['new']), 'music/new.mp3');
    await vi.waitFor(() => expect(names()).toEqual(['music/new.mp3']));
    expect(heard).toHaveBeenCalled();
    await songs.remove('music/new.mp3');
    expect(names()).toEqual([]);
    expect(phone.files.size).toBe(0);
  });
});

it('writes names, months and lengths', () => {
  expect(plainName('/sdcard/DCIM/100MZLLA/IMG_0001.jpg')).toBe('IMG_0001');
  expect([5, 65, 3725, NaN].map(lengthText)).toEqual(['0:05', '1:05', '1:02:05', '0:00']);
  const at = (month: number, day: number) => ({ date: new Date(2026, month, day).getTime() });
  expect(byMonth([at(11, 5), at(11, 1), at(4, 9)]).map(({ title, items }) => [title, items.length])).toEqual([['December 2026', 2], ['May 2026', 1]]);
});

describe('what a song says about itself', () => {
  const frame = (name: string, body: number[]) => [...text(name), ...big(body.length), 0, 0, ...body];
  const id3 = (...frames: number[][]) => blob([...text('ID3'), 3, 0, 0, ...[21, 14, 7, 0].map((by) => (frames.flat().length >> by) & 127), ...frames.flat()], Array<number>(20).fill(0));

  it('reads MP3', async () => {
    const wide = [1, 0xff, 0xfe, ...[...'Émile'].flatMap((letter) => little(letter.charCodeAt(0), 2))];
    const tags = await tagsOf(id3(frame('TIT2', [3, ...text('Low Tide')]), frame('TPE1', wide), frame('TRCK', [0, ...text('4/12')]), frame('APIC', [0, ...text('image/png'), 0, 3, ...text('cover'), 0, ...png])));
    expect(tags).toMatchObject({ title: 'Low Tide', artist: 'Émile', track: 4 });
    expect(tags.picture).toMatchObject({ type: 'image/png', size: png.length });
  });

  it('reads the old tag at the end of an MP3', async () => {
    const field = (words: string) => [...text(words), ...Array<number>(30 - words.length).fill(0)];
    expect(await tagsOf(blob(Array<number>(400).fill(9), text('TAG'), field('Song'), field('Singer'), field('Album'), text('1999'), Array<number>(28).fill(0), [0, 7], [0]))).toEqual({ title: 'Song', artist: 'Singer', album: 'Album', track: 7 });
  });

  const comments = (...said: string[]) => [...little(4), ...text('test'), ...little(said.length), ...said.flatMap((one) => { const bytes = [...new TextEncoder().encode(one)]; return [...little(bytes.length), ...bytes]; })];
  it('reads FLAC and Ogg', async () => {
    const said = comments('TITLE=Héron', 'artist=Skeins', 'TRACKNUMBER=2');
    const cover = [...big(3), ...big(9), ...text('image/png'), ...big(0), ...Array<number>(16).fill(0), ...big(png.length), ...png];
    const flac = await tagsOf(blob(text('fLaC'), [0, ...big(4, 3), 0, 0, 0, 0], [4, ...big(said.length, 3), ...said], [0x86, ...big(cover.length, 3), ...cover]));
    expect(flac).toMatchObject({ title: 'Héron', artist: 'Skeins', track: 2 });
    expect(flac.picture?.size).toBe(png.length);
    const page = (body: number[]) => [...text('OggS'), 0, 0, ...Array<number>(8).fill(0), ...little(77), ...little(0), ...little(0), 1, body.length, ...body];
    expect(await tagsOf(blob(page([...text('OpusHead'), 0, 0, 0]), page([...text('OpusTags'), ...said])))).toEqual({ title: 'Héron', artist: 'Skeins', track: 2 });
  });

  it('reads M4A', async () => {
    const box = (name: string, ...body: number[][]) => [...big(body.flat().length + 8), ...text(name), ...body.flat()];
    const data = (...body: number[][]) => box('data', big(1), big(0), ...body);
    const list = box('ilst', box('\xa9nam', data(text('Lake'))), box('\xa9alb', data(text('Long Way North'))), box('trkn', data([0, 0, 0, 5, 0, 9, 0, 0])), box('covr', data(png)));
    const tags = await tagsOf(blob(box('ftyp', text('M4A '), big(0)), box('moov', box('mvhd', big(0)), box('udta', box('meta', big(0), box('hdlr', big(0)), list)))));
    expect(tags).toMatchObject({ title: 'Lake', album: 'Long Way North', track: 5 });
    expect(tags.picture?.size).toBe(png.length);
  });

  it('is not upset by nonsense', async () => {
    expect(await tagsOf(blob([1, 2, 3]))).toEqual({});
    expect(await tagsOf(blob(text('OggS'), Array<number>(40).fill(255)))).toEqual({});
  });
});

it('reads what a camera wrote into a picture', async () => {
  // Two tables: the first says where the second is. Values longer than four bytes stand behind them.
  const entry = (tag: number, type: number, count: number, value: number[]) => [...little(tag, 2), ...little(type, 2), ...little(count), ...value];
  const main = [...little(1, 2), ...entry(0x8769, 4, 1, little(26)), ...little(0)];
  const more = [...little(4, 2), ...entry(0x829a, 5, 1, little(80)), ...entry(0x8827, 3, 1, [...little(200, 2), 0, 0]), ...entry(0x9003, 2, 20, little(88)), ...entry(0x9209, 3, 1, [...little(1, 2), 0, 0]), ...little(0)];
  const body = [...text('II'), ...little(42, 2), ...little(8), ...main, ...more, ...little(1), ...little(50), ...text('2026:12:26 14:05:00'), 0];
  const file = blob([0xff, 0xd8, 0xff, 0xe1, ...big(body.length + 8, 2), ...text('Exif'), 0, 0, ...body], [0xff, 0xc0, 0, 17, 8, ...big(3000, 2), ...big(4000, 2), ...Array<number>(12).fill(0)]);
  expect(await exif(file)).toEqual({ exposure: 0.02, iso: 200, flash: true, taken: new Date(2026, 11, 26, 14, 5).getTime() });
  expect(await jpegSize(file)).toEqual({ width: 4000, height: 3000 });
  expect(await exif(blob([1, 2, 3, 4]))).toEqual({});
});

it('keeps an enlarged picture on the screen', () => {
  const screen = { width: 360, height: 640 };
  const fitted = fit({ width: 4000, height: 3000 }, screen);
  expect(fitted).toEqual({ width: 360, height: 270 });
  expect(fit({ width: 40, height: 40 }, screen)).toEqual({ width: 80, height: 80 });
  expect(inside({ scale: 2, x: 500, y: 90 }, fitted, screen)).toEqual({ scale: 2, x: 180, y: 0 });
  // The point under the finger stays under it.
  const point = { x: 60, y: -20 };
  const zoom = around({ scale: 1, x: 0, y: 0 }, 3, point);
  expect({ x: zoom.x + (point.x / 1) * 3, y: zoom.y + point.y * 3 }).toEqual(point);
});

it('lays pictures out side by side, and rows under one another', () => {
  const items = (count: number, of = '') => Array.from({ length: count }, (_, at) => ({ id: `${of}${at}` }));
  const parts = [{ id: 'a', title: 'May', items: items(5, 'a') }, { id: 'b', title: '', items: items(1, 'b') }];
  const grid = lines(parts, 3, 100, 0);
  expect(grid.lines.map(({ top, items: some }) => [top, some?.length ?? 0])).toEqual([[0, 0], [36, 3], [138, 2], [240, 1]]);
  expect(grid.height).toBe(342);
  expect(lines(parts, 0, 0, 60).height).toBe(36 + 6 * 60);
});

it('is played from the tray and with the buttons of a headset', async () => {
  const phone = pretendPhone();
  const wishes: Wish[] = [];
  const tray = remote('/icon.svg', (wish) => wishes.push(wish));
  tray.status('PLAYING', 3, 60);
  await settle();
  expect(phone.ports['mediacomms']!.sent).toEqual([{ type: 'appinfo', data: { origin: location.origin, icon: '/icon.svg' } }, { type: 'status', data: { playStatus: 'PLAYING', position: 3000, duration: 60_000 } }]);
  phone.ports['mediacomms']!.say({ command: 'nexttrack' });
  phone.send('media-button', 'media-pause-button-press');
  phone.send('media-button', 'something-else');
  expect(wishes).toEqual(['next', 'pause']);
});

it('reads a large photo no larger than it is wanted', async () => {
  const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 4144 >> 8, 4144 & 255, 5520 >> 8, 5520 & 255, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0])], { type: 'image/jpeg' });
  const size = { width: 360, height: 640 };
  expect(await enough(photo, ALL, size)).toBe(4);
  expect(await enough(photo, { ...ALL, width: 0.5 }, size)).toBe(2);
  expect(await enough(photo, ALL, { width: 3000, height: 3000 })).toBe(1);
  expect(await enough(new Blob(['no photo']), ALL, size)).toBe(1);
});
