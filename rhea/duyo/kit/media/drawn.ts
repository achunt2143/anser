import { Bytes } from './bytes.js';
import { jpegSize, openPicture, toBlob } from './pictures.js';

/** A part of a picture, each number from 0 to 1. */
export interface Part {
  x: number;
  y: number;
  width: number;
  height: number;
}
export const ALL: Part = { x: 0, y: 0, width: 1, height: 1 };

/** The largest part in the middle that is as wide as high, or as `aspect` says. 0 is the whole picture. */
export function middle(aspect: number, picture: { width: number; height: number }): Part {
  if (!aspect) return ALL;
  const [width, height] = picture.width / picture.height > aspect ? [(picture.height * aspect) / picture.width, 1] : [1, picture.width / aspect / picture.height];
  return { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
}

const MOST_PIXELS = 12_000_000;

export interface Output {
  part?: Part;
  /** An SVG filter of the page, `url(#…)`. */
  filter?: string;
  /** As large as this. Without it, as large as it was. */
  size?: { width: number; height: number };
  /** At most as many bytes, about. */
  bytes?: number;
  type?: string;
}

/** How many times smaller a photo can be read when only this much of it is wanted. All of a large one takes seconds. */
export async function enough(file: Blob, part: Part, size: { width: number; height: number }): Promise<number> {
  const whole = await jpegSize(file);
  // It may lie on its side, so its shorter side has to do for the longer one.
  const least = Math.min(whole.width, whole.height) * Math.min(part.width, part.height);
  const times = least / Math.max(size.width, size.height);
  return [8, 4, 2].find((less) => less <= times) ?? 1;
}

/** Draws the picture again, as it was changed. Where nothing was, it is the same file. */
export async function drawn(file: Blob, { part = ALL, filter = '', size, bytes, type = file.type === 'image/png' ? 'image/png' : 'image/jpeg' }: Output): Promise<Blob> {
  const whole = part.width > 0.999 && part.height > 0.999;
  if (whole && !filter && !size && type === file.type && (!bytes || file.size <= bytes)) return file;
  const image = await openPicture(file, size && file.type === 'image/jpeg' ? await enough(file, part, size) : 1);
  const from = { x: part.x * image.naturalWidth, y: part.y * image.naturalHeight, width: part.width * image.naturalWidth, height: part.height * image.naturalHeight };
  // A JPEG needs about a third of a byte for a pixel.
  const most = Math.min(MOST_PIXELS, bytes ? bytes * 3 : Infinity);
  const scale = Math.min(1, Math.sqrt(most / (from.width * from.height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(size?.width ?? from.width * scale));
  canvas.height = Math.max(1, Math.round(size?.height ?? from.height * scale));
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  if (filter) context.filter = filter;
  context.drawImage(image, from.x, from.y, from.width, from.height, 0, 0, canvas.width, canvas.height);
  image.src = '';
  const blob = await toBlob(canvas, type, 0.92);
  canvas.width = canvas.height = 0;
  return type === 'image/jpeg' && file.type === 'image/jpeg' ? withExif(file, blob) : blob;
}

/**
 * Gives the new picture what the camera wrote into the old one, such as when it was taken. Only how it is held is not true
 * any more: it stands upright now.
 */
export async function withExif(old: Blob, made: Blob): Promise<Blob> {
  try {
    const bytes = await Bytes.of(old, 0, 128 * 1024);
    if (bytes.u16() !== 0xffd8) return made;
    while (bytes.left > 10) {
      const start = bytes.at;
      const mark = bytes.u16();
      const end = bytes.at + bytes.u16();
      if (mark === 0xffda || (mark & 0xff00) !== 0xff00 || end > bytes.size) return made;
      if (mark === 0xffe1 && bytes.name(6) === 'Exif\0\0') {
        const table = bytes.at;
        const little = bytes.name(2) === 'II';
        bytes.skip(2);
        bytes.at = table + bytes.u32(little);
        for (let count = bytes.u16(little); count > 0; count--, bytes.skip(10)) if (bytes.u16(little) === 0x0112) bytes.view.setUint16(bytes.at + 6, 1, little);
        return new Blob([made.slice(0, 2), bytes.all.slice(start, end), made.slice(2)], { type: made.type });
      }
      bytes.at = end;
    }
  } catch {
    // Then without it.
  }
  return made;
}
