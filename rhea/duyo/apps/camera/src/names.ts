import { answer, storage } from '#kit';
import { kept } from '#kit/db.js';

/** Where the camera is in its counting, under the name Gaia's camera kept it, so that it goes on from there. */
const KEY = 'dcf_key';
interface Count {
  file: number;
  dir: number;
}

const there = (kind: 'pictures' | 'videos', name: string) => answer(storage(kind).get(name)).then(() => true, () => false);

/** The next name for a photo or a video, as cameras name them: `DCIM/100MZLLA/IMG_0001.jpg`. */
export async function nextName(kind: 'pictures' | 'videos', ending: string): Promise<string> {
  let { file, dir } = await kept.get<Count>(KEY, { file: 1, dir: 100 });
  for (;;) {
    const name = `DCIM/${dir}MZLLA/${kind === 'pictures' ? 'IMG' : 'VID'}_${String(file).padStart(4, '0')}.${ending}`;
    [file, dir] = file < 9999 ? [file + 1, dir] : [1, dir + 1];
    if (await there(kind, name)) continue;
    await kept.set(KEY, { file, dir });
    return name;
  }
}
