import { library, monthText, plainName, type Known, type Library, type ShelfPart } from '#kit/media/index.js';
import { readPicture, type PictureInfo } from '#kit/media/pictures.js';
import { readVideo } from '#kit/media/videos.js';

/** A picture, or a video of the camera, which has a length. */
export interface PhotoInfo extends PictureInfo {
  length?: number;
}
export type Photo = Known<PhotoInfo>;
export type Photos = Library<PhotoInfo>;

/** Older cameras of Anser put a picture beside every video. It is not a photo. */
const BESIDE_VIDEO = /DCIM\/\d{3}MZLLA\/VID_\d{4}\.jpg$/;
const OF_CAMERA = /(^|\/)DCIM\//;
/** A third of the screen, in its own pixels. */
const SMALL = 320;

export const photos = (): Photos =>
  library<PhotoInfo>({
    name: 'gallery',
    version: 1,
    kinds: ['pictures', 'videos'],
    // Films from elsewhere are the Video app's.
    wanted: (name, kind) => (kind === 'videos' ? OF_CAMERA.test(name) : !BESIDE_VIDEO.test(name)),
    read: (file, kind) => (kind === 'videos' ? readVideo(file, SMALL) : readPicture(file, SMALL)),
  });

/** When it was taken, as far as it says so. */
export const taken = (photo: Photo): number => photo.info.taken ?? photo.date;
export const inOrder = (list: Photo[]): Photo[] => [...list].sort((a, b) => taken(b) - taken(a) || (a.name < b.name ? 1 : -1));

export function months(list: Photo[], chosen: Set<string>): ShelfPart[] {
  const parts: ShelfPart[] = [];
  for (const photo of list) {
    const title = monthText(taken(photo));
    if (parts.at(-1)?.title !== title) parts.push({ id: title, title, items: [] });
    const video = photo.kind === 'videos';
    parts.at(-1)!.items.push({ id: photo.name, label: `${video ? 'Video' : 'Photo'} ${plainName(photo.name)}, ${new Date(taken(photo)).toLocaleDateString()}`, picture: photo.info.small, ...(video ? { mark: 'video' } : {}), chosen: chosen.has(photo.name) });
  }
  return parts;
}
