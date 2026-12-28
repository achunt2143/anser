import { Bytes } from './bytes.js';

/** What a camera wrote into its picture. Everything may be missing. */
export interface Exif {
  /** When it was taken, in ms. */
  taken?: number;
  /** f-number */
  aperture?: number;
  /** Seconds */
  exposure?: number;
  iso?: number;
  flash?: boolean;
  /** mm */
  focal?: number;
}

const TAGS = { DateTimeOriginal: 0x9003, ExposureTime: 0x829a, FNumber: 0x829d, Iso: 0x8827, Flash: 0x9209, FocalLength: 0x920a } as const;
const SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

/** `2026:12:26 14:05:00`, in the time of the place it was taken at. */
function exifDate(text: string): number | undefined {
  const [year, month, day, hour, minute, second] = (text.match(/\d+/g) ?? []).map(Number);
  if (!year || !month || !day) return undefined;
  return new Date(year, month - 1, day, hour ?? 0, minute ?? 0, second ?? 0).getTime();
}

/** One table of tags, as numbers or text. */
function table(bytes: Bytes, start: number, offset: number, little: boolean): Map<number, number | string> {
  const values = new Map<number, number | string>();
  bytes.at = start + offset;
  const count = bytes.u16(little);
  for (let entry = start + offset + 2, index = 0; index < count; index++, entry += 12) {
    bytes.at = entry;
    const [tag, type, length] = [bytes.u16(little), bytes.u16(little), bytes.u32(little)];
    if ((SIZES[type] ?? 0) * length > 4) bytes.at = start + bytes.u32(little);
    if (type === 2) values.set(tag, bytes.name(Math.min(length, 64)).replace(/\0.*$/s, ''));
    else if (type === 3) values.set(tag, bytes.u16(little));
    else if (type === 4) values.set(tag, bytes.u32(little));
    else if (type === 5) values.set(tag, bytes.u32(little) / (bytes.u32(little) || 1));
  }
  return values;
}

/** Reads what the camera wrote, which stands near the beginning of a JPEG. */
export async function exif(file: Blob): Promise<Exif> {
  try {
    const bytes = await Bytes.of(file, 0, 128 * 1024);
    if (bytes.u16() !== 0xffd8) return {};
    while (bytes.left > 4) {
      const mark = bytes.u16();
      const next = bytes.at + bytes.u16();
      if (mark === 0xffda || (mark & 0xff00) !== 0xff00) return {};
      if (mark === 0xffe1 && bytes.name(6) === 'Exif\0\0') {
        const start = bytes.at;
        const little = bytes.name(2) === 'II';
        bytes.skip(2);
        const main = table(bytes, start, bytes.u32(little), little);
        const more = main.get(0x8769);
        const tags = typeof more === 'number' ? table(bytes, start, more, little) : main;
        const number = (tag: number) => (typeof tags.get(tag) === 'number' ? (tags.get(tag) as number) : undefined);
        const flash = number(TAGS.Flash);
        const read: Exif = {
          taken: exifDate(String(tags.get(TAGS.DateTimeOriginal) ?? '')),
          aperture: number(TAGS.FNumber),
          exposure: number(TAGS.ExposureTime),
          iso: number(TAGS.Iso),
          flash: flash === undefined ? undefined : (flash & 1) === 1,
          focal: number(TAGS.FocalLength),
        };
        return Object.fromEntries(Object.entries(read).filter(([, value]) => value !== undefined)) as Exif;
      }
      bytes.at = next;
    }
  } catch {
    // Cut off or broken: then nothing is known.
  }
  return {};
}

export const toBlob = (canvas: HTMLCanvasElement, type = 'image/jpeg', quality = 0.85): Promise<Blob> =>
  new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture is too large'))), type, quality));

/** A small one of it: its shorter side has `short` pixels, and the longer one not more than three times that. */
export function shrink(source: CanvasImageSource, width: number, height: number, short: number): Promise<Blob> {
  const scale = Math.min(1, short / Math.min(width, height), (short * 3) / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  // A JPEG cannot be seen through.
  context.fillStyle = '#26313a';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return toBlob(canvas);
}

/** Opens a picture. `less` lets the engine read a large one at an eighth of its size, or a quarter, or half. */
export async function openPicture(blob: Blob, less = 1): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = less > 1 ? `${url}#-moz-samplesize=${less}` : url;
    await image.decode();
    return image;
  } finally {
    // It is read; what it was read from may go.
    URL.revokeObjectURL(url);
  }
}

/** How large a JPEG is, as its header says, before it is turned. 0 if it does not say. */
export async function jpegSize(file: Blob): Promise<{ width: number; height: number }> {
  try {
    let bytes = await Bytes.of(file, 0, 256 * 1024);
    let base = 0;
    if (bytes.u16() !== 0xffd8) return { width: 0, height: 0 };
    for (;;) {
      if (bytes.left < 9) {
        base += bytes.at;
        bytes = await Bytes.of(file, base, base + 64 * 1024);
        if (bytes.size < 9) break;
      }
      const mark = bytes.u16();
      const next = bytes.at + bytes.u16();
      if (mark >= 0xffc0 && mark <= 0xffcf && ![0xffc4, 0xffc8, 0xffcc].includes(mark)) {
        bytes.skip(1);
        const height = bytes.u16();
        return { width: bytes.u16(), height };
      }
      if ((mark & 0xff00) !== 0xff00) break;
      bytes.at = next;
    }
  } catch {
    // It ends too early.
  }
  return { width: 0, height: 0 };
}

export interface PictureInfo extends Exif {
  width: number;
  height: number;
  small: Blob;
}

/** What Gallery wants to know of a picture: how large it is, when it was taken, and a small one of it. */
export async function readPicture(file: Blob, short: number): Promise<PictureInfo> {
  const said = file.type === 'image/jpeg' ? await jpegSize(file) : { width: 0, height: 0 };
  // Enough pixels are left for the small one.
  const less = [8, 4, 2].find((by) => Math.min(said.width, said.height) / by >= short) ?? 1;
  const image = await openPicture(file, less);
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height) throw new Error('No picture');
  const small = await shrink(image, width, height, short);
  image.src = '';
  // Its true size, turned as it is shown.
  const large = Math.max(said.width, said.height, width, height);
  const lesser = less > 1 ? Math.min(said.width, said.height) : Math.min(width, height);
  return { width: width >= height ? large : lesser, height: width >= height ? lesser : large, small, ...(file.type === 'image/jpeg' ? await exif(file) : {}) };
}
