import { answer, storage } from '#kit';
import { library, plainName, type Known, type Library, type ShelfItem, type ShelfPart } from '#kit/media/index.js';
import { openPicture, shrink } from '#kit/media/pictures.js';
import { tagsOf, type Tags } from '#kit/media/tags.js';

import { oldMarks } from './old.js';

export interface SongInfo extends Omit<Tags, 'picture'> {
  title: string;
  /** A small one of its cover. */
  cover?: Blob;
  /** Stars from 1 to 5, and how often it was played to its end. */
  rated?: number;
  played?: number;
}
export type Song = Known<SongInfo>;
export type Songs = Library<SongInfo>;
/** As much of a library as the player needs; a song of another app is one of its own. */
export type Source = Pick<Songs, 'get' | 'file' | 'update'>;

/** These are the ringer's. */
const SOUNDS = /^(\/[^/]*\/)?(Ringtones|Notifications|Alarms)\//i;
const COVER = 320;
/** What a cover is called that lies beside the songs. */
const BESIDE = ['cover.jpg', 'folder.jpg', 'front.jpg', 'album.jpg', 'Cover.jpg', 'Folder.jpg', 'cover.png', 'folder.png'];

const folderOf = (name: string) => name.slice(0, name.lastIndexOf('/') + 1);

/** Covers that were made small already. The songs of an album have the same one. */
function covers() {
  const made = new Map<string, Promise<Blob | undefined>>();
  const small = async (blob: Blob) => {
    const image = await openPicture(blob);
    return shrink(image, image.naturalWidth, image.naturalHeight, COVER);
  };
  const beside = async (folder: string) => {
    for (const name of BESIDE) {
      const blob = await answer(storage('pictures').get(folder + name)).catch(() => null);
      if (blob) return small(blob);
    }
    return undefined;
  };
  return (name: string, { album, picture }: Tags): Promise<Blob | undefined> => {
    const folder = folderOf(name);
    const key = picture ? `${album} ${picture.size}` : folder;
    if (!made.has(key)) made.set(key, (picture ? small(picture) : beside(folder)).catch(() => undefined));
    return made.get(key)!;
  };
}

export function songs(): Songs {
  const cover = covers();
  const old = oldMarks();
  const audio = new Audio();
  return library<SongInfo>({
    name: 'music',
    version: 1,
    kinds: ['music'],
    wanted: (name) => !SOUNDS.test(name),
    async read(file) {
      if (!audio.canPlayType(file.type)) return null;
      const tags = await tagsOf(file);
      const { picture: _picture, ...words } = tags;
      return { ...words, title: words.title ?? plainName(file.name), cover: await cover(file.name, tags), ...(await old).get(file.name) };
    },
  });
}

// ---- In order --------------------------------------------------------------------------------------------------------

export const UNKNOWN_ARTIST = 'Unknown artist';
export const UNKNOWN_ALBUM = 'Unknown album';
const compare = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true }).compare;
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const artistOf = ({ info }: Song): string => info.artist ?? UNKNOWN_ARTIST;
/** Songs of one album: those of one maker, or where nobody says so, those that lie together. */
const albumKey = ({ name, info }: Song) => `${plain(info.album ?? '')}|${info.albumArtist ? plain(info.albumArtist) : folderOf(name)}`;

export interface Album {
  key: string;
  title: string;
  artist: string;
  cover?: Blob;
  songs: Song[];
}

const inAlbum = (a: Song, b: Song) => (a.info.disc ?? 1) - (b.info.disc ?? 1) || (a.info.track ?? 999) - (b.info.track ?? 999) || compare(a.info.title, b.info.title);
export const byTitle = (list: Song[]): Song[] => [...list].sort((a, b) => compare(a.info.title, b.info.title));

/** The albums, by title. */
export function albums(list: Song[]): Album[] {
  const all = new Map<string, Album>();
  for (const song of list) {
    const key = albumKey(song);
    const album = all.get(key) ?? { key, title: song.info.album ?? UNKNOWN_ALBUM, artist: song.info.albumArtist ?? artistOf(song), songs: [] };
    all.set(key, album);
    album.songs.push(song);
    album.cover ??= song.info.cover;
    if (!song.info.albumArtist && album.artist !== artistOf(song)) album.artist = 'Various artists';
  }
  for (const album of all.values()) album.songs.sort(inAlbum);
  return [...all.values()].sort((a, b) => compare(a.title, b.title));
}

export interface Artist {
  name: string;
  cover?: Blob;
  songs: Song[];
}
export function artists(list: Song[]): Artist[] {
  const all = new Map<string, Artist>();
  for (const song of list) {
    const name = artistOf(song);
    const artist = all.get(plain(name)) ?? { name, songs: [] };
    all.set(plain(name), artist);
    artist.songs.push(song);
    artist.cover ??= song.info.cover;
  }
  return [...all.values()].sort((a, b) => compare(a.name, b.name));
}

/** Gaia's playlists, which make themselves. */
export const PLAYLISTS = [
  { id: 'rated', title: 'Highest rated', icon: 'star' },
  { id: 'added', title: 'Recently added', icon: 'import' },
  { id: 'most', title: 'Most played', icon: 'repeat' },
  { id: 'least', title: 'Least played', icon: 'note' },
] as const;
export type Playlist = (typeof PLAYLISTS)[number]['id'];

export function playlist(id: Playlist, list: Song[]): Song[] {
  const [rated, played] = [(song: Song) => song.info.rated ?? 0, (song: Song) => song.info.played ?? 0];
  const all = byTitle(list);
  if (id === 'rated') return all.filter(rated).sort((a, b) => rated(b) - rated(a));
  if (id === 'most') return all.filter(played).sort((a, b) => played(b) - played(a));
  if (id === 'least') return all.sort((a, b) => played(a) - played(b));
  return all.sort((a, b) => b.date - a.date);
}

export const contains = (words: string, ...texts: Array<string | undefined>): boolean => {
  const all = plain(texts.filter(Boolean).join(' '));
  return plain(words).split(/\s+/).every((word) => all.includes(word));
};

// ---- On the shelf ----------------------------------------------------------------------------------------------------

/** What a letter's part of the list is called. */
const letter = (text: string) => {
  const first = plain(text).charAt(0).toUpperCase();
  return /\p{L}/u.test(first) ? first : '#';
};
export function byLetter<T>(list: T[], title: (one: T) => string, item: (one: T) => ShelfItem): ShelfPart[] {
  const parts = new Map<string, ShelfPart>();
  for (const one of list) {
    const id = letter(title(one));
    if (!parts.has(id)) parts.set(id, { id, title: id, items: [] });
    parts.get(id)!.items.push(item(one));
  }
  return [...parts.values()];
}

export const songItem = (song: Song, now: string | null, detail = artistOf(song)): ShelfItem => ({ id: song.name, title: song.info.title, detail, picture: song.info.cover, icon: 'note', current: song.name === now });
export const albumItem = ({ key, title, artist, cover }: Album): ShelfItem => ({ id: key, title, detail: artist, picture: cover, icon: 'note' });
export const artistItem = ({ name, cover, songs: { length } }: Artist): ShelfItem => ({ id: name, title: name, detail: length === 1 ? '1 song' : `${length} songs`, picture: cover, icon: 'person' });
