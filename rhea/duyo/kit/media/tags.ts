import { Bytes, utf8 } from './bytes.js';

/** What a song says about itself. */
export interface Tags {
  title?: string;
  artist?: string;
  album?: string;
  /** Who made the album, where its songs are by several. */
  albumArtist?: string;
  genre?: string;
  track?: number;
  disc?: number;
  picture?: Blob;
}

const number = (text: string | undefined) => (text && parseInt(text, 10) > 0 ? parseInt(text, 10) : undefined);
const clean = (text: string) => text.replace(/\0+$/, '').trim();
/** Whatever a tag calls itself, it is a picture by what is in it. */
const picture = (bytes: Uint8Array): Blob | undefined => {
  const type = bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : bytes[0] === 0x89 && bytes[1] === 0x50 ? 'image/png' : bytes[0] === 0x47 && bytes[1] === 0x49 ? 'image/gif' : bytes[8] === 0x57 && bytes[9] === 0x45 ? 'image/webp' : '';
  return type && bytes.length > 64 ? new Blob([bytes as Uint8Array<ArrayBuffer>], { type }) : undefined;
};

// ---- ID3: MP3 -------------------------------------------------------------------------------------------------------

const ID3: Record<string, 'title' | 'artist' | 'album' | 'albumArtist' | 'genre' | 'track' | 'disc' | 'picture'> = {
  TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist', TPE2: 'albumArtist', TP2: 'albumArtist', TALB: 'album', TAL: 'album', TCON: 'genre', TCO: 'genre',
  TRCK: 'track', TRK: 'track', TPOS: 'disc', TPA: 'disc', APIC: 'picture', PIC: 'picture',
};

function id3Text(bytes: Uint8Array): string {
  const how = bytes[0];
  const body = bytes.subarray(1);
  if (how === 3) return clean(utf8(body).split('\0')[0]!);
  if (how === 1 || how === 2) {
    const big = how === 2 || (body[0] === 0xfe && body[1] === 0xff);
    const text = new TextDecoder(big ? 'utf-16be' : 'utf-16le').decode(body.subarray(0, body.length & ~1));
    return clean(text.replace(/^\ufeff/, '').split('\0')[0]!);
  }
  return clean(new TextDecoder('windows-1252').decode(body).split('\0')[0]!);
}

/** The picture stands behind its type, its kind and its description. */
function id3Picture(bytes: Uint8Array, old: boolean): { kind: number; blob: Blob } | undefined {
  let at = 1;
  if (old) at += 3;
  else while (bytes[at++]) if (at > bytes.length) return undefined;
  const kind = bytes[at++]!;
  const wide = bytes[0] === 1 || bytes[0] === 2;
  if (wide) {
    while (at + 1 < bytes.length && (bytes[at] || bytes[at + 1])) at += 2;
    at += 2;
  } else while (at < bytes.length && bytes[at++]);
  const blob = picture(bytes.subarray(at));
  return blob && { kind, blob };
}

/** Some programs write 0xff 0x00 where they mean 0xff. */
function undo(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  let length = 0;
  for (let at = 0; at < bytes.length; at++) {
    out[length++] = bytes[at]!;
    if (bytes[at] === 0xff && bytes[at + 1] === 0) at++;
  }
  return out.subarray(0, length);
}

async function id3(file: Blob): Promise<Tags> {
  const head = await Bytes.of(file, 0, 10);
  head.skip(3);
  const version = head.u8();
  head.skip(1);
  const flags = head.u8();
  const size = head.safe32();
  const raw = (await Bytes.of(file, 10, 10 + size)).all;
  const all = version < 4 && flags & 0x80 ? undo(raw) : raw;
  const bytes = new Bytes(all.buffer as ArrayBuffer, all.byteOffset, all.length);
  if (flags & 0x40 && version > 2) {
    const more = version === 4 ? bytes.safe32() - 4 : bytes.u32();
    bytes.skip(more);
  }
  const tags: Tags = {};
  let front = false;
  const old = version === 2;
  while (bytes.left > (old ? 6 : 10)) {
    const name = bytes.name(old ? 3 : 4);
    if (!/^[A-Z0-9]+$/.test(name)) break;
    const length = old ? bytes.u24() : version === 4 ? bytes.safe32() : bytes.u32();
    const [, how] = old ? [0, 0] : [bytes.u8(), bytes.u8()];
    if (length > bytes.left) break;
    let body = bytes.part(length);
    const what = ID3[name];
    if (!what || !length || (version === 4 ? how! & 0x0c : how! & 0xc0)) continue; // packed or locked
    if (version === 4 && how! & 0x02) body = undo(body);
    if (version === 4 && how! & 0x01) body = body.subarray(4);
    if (what === 'picture') {
      const found = id3Picture(body, old);
      if (found && (!tags.picture || (found.kind === 3 && !front))) {
        tags.picture = found.blob;
        front = found.kind === 3;
      }
    } else if (what === 'track' || what === 'disc') tags[what] ??= number(id3Text(body));
    else tags[what] ??= id3Text(body) || undefined;
  }
  return tags;
}

/** The old kind, 128 bytes at the end of the file. */
async function id3v1(file: Blob): Promise<Tags> {
  if (file.size < 128) return {};
  const bytes = await Bytes.of(file, file.size - 128);
  if (bytes.name(3) !== 'TAG') return {};
  const text = (length: number) => clean(new TextDecoder('windows-1252').decode(bytes.part(length)).split('\0')[0]!) || undefined;
  const tags: Tags = { title: text(30), artist: text(30), album: text(30) };
  bytes.skip(4);
  const comment = bytes.part(30);
  if (!comment[28] && comment[29]) tags.track = comment[29];
  return tags;
}

// ---- Vorbis comments: Ogg, Opus, FLAC --------------------------------------------------------------------------------

function flacPicture(all: Uint8Array): Blob | undefined {
  const bytes = new Bytes(all.buffer as ArrayBuffer, all.byteOffset, all.length);
  bytes.skip(4);
  bytes.skip(bytes.u32());
  bytes.skip(bytes.u32());
  bytes.skip(16);
  return picture(bytes.part(bytes.u32()));
}

function comments(bytes: Bytes): Tags {
  const tags: Tags = {};
  bytes.skip(bytes.u32(true));
  for (let count = bytes.u32(true); count > 0 && bytes.left > 4; count--) {
    const length = bytes.u32(true);
    if (length > bytes.left) break;
    const line = utf8(bytes.part(length));
    const at = line.indexOf('=');
    const value = line.slice(at + 1).trim();
    if (!value) continue;
    switch (line.slice(0, at).toUpperCase()) {
      case 'TITLE': tags.title ??= value; break;
      case 'ARTIST': tags.artist ??= value; break;
      case 'ALBUM': tags.album ??= value; break;
      case 'ALBUMARTIST': tags.albumArtist ??= value; break;
      case 'GENRE': tags.genre ??= value; break;
      case 'TRACKNUMBER': tags.track ??= number(value); break;
      case 'DISCNUMBER': tags.disc ??= number(value); break;
      case 'METADATA_BLOCK_PICTURE': {
        const text = atob(value);
        tags.picture ??= flacPicture(Uint8Array.from(text, (letter) => letter.charCodeAt(0)));
      }
    }
  }
  return tags;
}

/** The second packet of the first stream holds them. It may go over many pages. */
async function ogg(file: Blob): Promise<Tags> {
  const bytes = await Bytes.of(file, 0, 4 * 1024 * 1024);
  const packets: number[][] = [[]];
  let stream: number | undefined;
  while (bytes.left > 27 && packets.length < 3) {
    if (bytes.name(4) !== 'OggS') break;
    const from = bytes.skip(10).u32(true);
    bytes.skip(8);
    const lacing = bytes.part(bytes.u8());
    stream ??= from;
    for (const length of lacing) {
      const part = bytes.part(length);
      if (from !== stream || packets.length > 2) continue;
      for (const byte of part) packets.at(-1)!.push(byte);
      if (length < 255) packets.push([]);
    }
  }
  const second = new Bytes(new Uint8Array(packets[1] ?? []).buffer);
  const start = second.name(8);
  if (start.startsWith('\x03vorbis')) second.at = 7;
  else if (start !== 'OpusTags') return {};
  return comments(second);
}

async function flac(file: Blob): Promise<Tags> {
  let tags: Tags = {};
  let cover: Blob | undefined;
  for (let at = 4; at < file.size; ) {
    const head = await Bytes.of(file, at, at + 4);
    const kind = head.u8();
    const length = head.u24();
    if ((kind & 0x7f) === 4) tags = comments(await Bytes.of(file, at + 4, at + 4 + length));
    if ((kind & 0x7f) === 6) cover ??= flacPicture((await Bytes.of(file, at + 4, at + 4 + length)).all);
    if (kind & 0x80) break;
    at += 4 + length;
  }
  return cover ? { ...tags, picture: cover } : tags;
}

// ---- MP4: M4A, AAC -------------------------------------------------------------------------------------------------

const MP4: Record<string, 'title' | 'artist' | 'album' | 'albumArtist' | 'genre'> = { '\xa9nam': 'title', '\xa9ART': 'artist', aART: 'albumArtist', '\xa9alb': 'album', '\xa9gen': 'genre' };

/** Goes through boxes in boxes: moov, udta, meta, ilst. */
async function mp4(file: Blob, start = 0, end = file.size): Promise<Tags> {
  for (let at = start; at + 8 <= end; ) {
    const head = await Bytes.of(file, at, at + 16);
    let size = head.u32();
    const name = head.name(4);
    let inside = 8;
    if (size === 1) {
      size = head.u32() * 2 ** 32 + head.u32();
      inside = 16;
    } else if (size === 0) size = end - at;
    if (size < 8) break;
    if (name === 'moov' || name === 'udta') return mp4(file, at + inside, at + size);
    if (name === 'meta') return mp4(file, at + inside + 4, at + size);
    if (name === 'ilst') return list(await Bytes.of(file, at + inside, at + size));
    at += size;
  }
  return {};
}

function list(bytes: Bytes): Tags {
  const tags: Tags = {};
  while (bytes.left > 24) {
    const start = bytes.at;
    const size = bytes.u32();
    const name = bytes.name(4);
    const length = bytes.u32() - 16;
    if (size < 24 || bytes.name(4) !== 'data' || length > bytes.left) break;
    const body = bytes.skip(8).part(length);
    const what = MP4[name];
    if (what) tags[what] ??= clean(utf8(body)) || undefined;
    else if (name === 'trkn' && body[3]) tags.track = (body[2]! << 8) | body[3];
    else if (name === 'disk' && body[3]) tags.disc = (body[2]! << 8) | body[3];
    else if (name === 'covr') tags.picture ??= picture(body);
    bytes.at = start + size;
  }
  return tags;
}

/** Reads what a song says about itself. One that says nothing, or nonsense, says `{}`. */
export async function tagsOf(file: Blob): Promise<Tags> {
  try {
    const head = await Bytes.of(file, 0, 12);
    if (head.size < 12) return {};
    const start = head.name(12);
    const tags = await (start.startsWith('ID3') ? id3(file) : start.startsWith('OggS') ? ogg(file) : start.startsWith('fLaC') ? flac(file) : start.slice(4, 8) === 'ftyp' ? mp4(file) : id3v1(file));
    return Object.fromEntries(Object.entries(tags).filter(([, value]) => value !== undefined));
  } catch (error) {
    console.warn(`No tags: ${String(error)}`);
    return {};
  }
}
