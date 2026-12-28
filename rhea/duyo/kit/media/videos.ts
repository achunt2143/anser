import { shrink } from './pictures.js';

export interface VideoInfo {
  width: number;
  height: number;
  /** Seconds */
  length: number;
  /** A small picture of it. */
  small: Blob;
}

/** Longer than this the engine takes only with a file it cannot read. */
const PATIENCE_MS = 5000;

const event = (video: HTMLVideoElement, name: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`The video says no "${name}"`)), PATIENCE_MS);
    const done = (how: () => void) => () => (clearTimeout(timer), how());
    video.addEventListener(name, done(resolve), { once: true });
    video.addEventListener('error', done(() => reject(new Error(video.error?.message || 'No video'))), { once: true });
  });

/** A video that is nowhere on the page, for looking into it. */
async function withVideo<T>(file: Blob, use: (video: HTMLVideoElement) => Promise<T>): Promise<T> {
  const video = document.createElement('video');
  const url = URL.createObjectURL(file);
  video.muted = true;
  video.preload = 'auto';
  try {
    const known = event(video, 'loadeddata');
    video.src = url;
    await known;
    return await use(video);
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

/** A video that was recorded and not finished properly does not say how long it is; its end does. */
async function lengthOf(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration)) return video.duration;
  const there = event(video, 'seeked');
  video.currentTime = 1e6;
  await there;
  return Number.isFinite(video.duration) ? video.duration : video.currentTime;
}

/** Its size, its length and a small picture of it, from a moment after its beginning. */
export function readVideo(file: Blob, short: number): Promise<VideoInfo> {
  return withVideo(file, async (video) => {
    if (!video.videoWidth) throw new Error('Only sound');
    const length = await lengthOf(video);
    const at = Math.min(1, length / 10);
    if (Math.abs(video.currentTime - at) > 0.01) {
      const there = event(video, 'seeked');
      video.currentTime = at;
      await there.catch(() => {});
    }
    const { videoWidth: width, videoHeight: height } = video;
    return { width, height, length, small: await shrink(video, width, height, short) };
  });
}
