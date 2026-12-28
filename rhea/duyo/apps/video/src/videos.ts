import { answer, sizeText, storage, timeText } from '#kit';
import { byMonth, fileName, lengthText, library, plainName, type Known, type Library, type ShelfPart } from '#kit/media/index.js';
import { readVideo, type VideoInfo } from '#kit/media/videos.js';

export interface FilmInfo extends VideoInfo {
  /** Where it was left, in seconds. */
  at?: number;
  /** It was played once. */
  seen?: boolean;
}
export type Film = Known<FilmInfo>;
export type Films = Library<FilmInfo>;

/** Half as wide as the screen, in its own pixels, is enough. */
const SMALL = 240;

export const films = (): Films => library<FilmInfo>({ name: 'video', version: 1, kinds: ['videos'], read: (file) => readVideo(file, SMALL) });

/** What the user filmed was seen by them already. */
const OF_CAMERA = /DCIM\/\d{3}MZLLA\/VID_\d{4}\./;

export const months = (list: Film[], chosen: Set<string>): ShelfPart[] =>
  byMonth(list).map(({ items, ...month }) => ({
    ...month,
    items: items.map(({ name, size, info }) => ({
      id: name,
      title: plainName(name),
      detail: `${lengthText(info.length)} · ${sizeText(size)}`,
      picture: info.small,
      fresh: !info.seen && !OF_CAMERA.test(name),
      chosen: chosen.has(name),
    })),
  }));

export function facts({ name, type, size, date, info }: Film): Array<[string, string]> {
  const when = new Date(date);
  return [
    ['Name', fileName(name)],
    ['Length', lengthText(info.length)],
    ['Size', sizeText(size)],
    ['Video type', type],
    ['Date taken', `${when.toLocaleDateString(undefined, { dateStyle: 'long' })}, ${timeText(when)}`],
    ['Resolution', `${info.width} × ${info.height}`],
  ];
}

/** The text of a film, which lies beside it: `Lake.mp4` and `Lake.vtt`. */
export const captionsOf = (name: string): Promise<Blob | null> => answer(storage('sdcard').get(name.replace(/\.[^.]+$/, '.vtt'))).catch(() => null);
