import { answer, storage } from '#kit';
import { readPicture } from '#kit/media/pictures.js';
import { readVideo } from '#kit/media/videos.js';

/** A photo or a video that was taken since the camera was opened. */
export interface Taken {
  name: string;
  kind: 'pictures' | 'videos';
  width: number;
  height: number;
  small: Blob | null;
}

export const fileOf = ({ kind, name }: Pick<Taken, 'kind' | 'name'>): Promise<File> => answer(storage(kind).get(name));

/** Its size and a small picture of it. */
export async function look(kind: Taken['kind'], name: string): Promise<Taken> {
  const file = await fileOf({ kind, name });
  const { width, height, small } = await (kind === 'pictures' ? readPicture(file, 320) : readVideo(file, 320));
  return { name, kind, width, height, small };
}
