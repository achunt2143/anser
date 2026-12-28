import { pretendActivity, pretendWhereNeeded } from '#kit/pretend.js';

import type { Control, Size } from './lens.js';

const SIZES: Size[] = [{ width: 4608, height: 3456 }, { width: 4608, height: 2592 }, { width: 1920, height: 1080 }];

/** A camera that sees hills go by, or the user, who is a face. */
class PretendCamera extends EventTarget {
  capabilities;
  flashMode = 'off';
  sceneMode = 'auto';
  zoom = 1;
  /** What was asked of it, for the tests. */
  asked: Array<[what: string, how?: unknown]> = [];
  stream: MediaStream | null = null;
  private drawing: ReturnType<typeof setInterval> | undefined;
  private canvas = document.createElement('canvas');
  private path = '';
  constructor(readonly name: 'back' | 'front') {
    super();
    const back = name === 'back';
    this.capabilities = {
      pictureSizes: back ? SIZES : SIZES.slice(1),
      recorderProfiles: { '1080p': { video: SIZES[2]! }, '720p': { video: { width: 1280, height: 720 } } },
      flashModes: back ? ['auto', 'on', 'off', 'torch'] : ['off'],
      sceneModes: back ? ['auto', 'hdr'] : ['auto'],
      zoomRatios: Array.from({ length: 31 }, (_, at) => 1 + at / 10),
      maxFocusAreas: back ? 1 : 0,
    };
    [this.canvas.width, this.canvas.height] = [540, 960];
    if (!this.canvas.captureStream) return;
    this.drawing = setInterval(() => this.draw(), 100);
    this.draw();
    this.stream = this.canvas.captureStream(10);
  }
  private draw() {
    const context = this.canvas.getContext('2d')!;
    const time = performance.now() / 3000;
    const hue = this.name === 'back' ? 200 : 20;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = `hsl(${hue} 60% 65%)`;
    context.fillRect(0, 0, 540, 960);
    context.translate(270, 480);
    context.scale(this.zoom, this.zoom);
    context.translate(-270, -480);
    context.fillStyle = `hsl(${hue + 200} 90% 75%)`;
    context.beginPath();
    context.arc(this.name === 'back' ? 380 : 270, this.name === 'back' ? 300 : 420, this.name === 'back' ? 60 : 170, 0, 7);
    context.fill();
    for (let ridge = 0; ridge < 3; ridge++) {
      context.fillStyle = `hsl(${hue - 70} 30% ${40 - ridge * 11}%)`;
      context.beginPath();
      context.moveTo(0, 960);
      for (let x = 0; x <= 540; x += 10) context.lineTo(x, 560 + ridge * 110 + Math.sin(x / (90 - ridge * 15) + time * (ridge + 1) * 0.3 + ridge * 2) * 45);
      context.lineTo(540, 960);
      context.fill();
    }
  }
  private tell(type: string, more: object = {}) {
    this.dispatchEvent(Object.assign(new Event(type), more));
  }
  setConfiguration(options: object) {
    this.asked.push(['set', { ...options, flash: this.flashMode, scene: this.sceneMode }]);
    return Promise.resolve();
  }
  setFocusAreas(areas: unknown[]) {
    if (areas.length) this.asked.push(['areas', areas[0]]);
  }
  async autoFocus() {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return true;
  }
  resumeContinuousFocus() {}
  private picture() {
    return new Promise<Blob>((resolve) => (this.canvas.toBlob ? this.canvas.toBlob((blob) => resolve(blob ?? new Blob(['photo'], { type: 'image/jpeg' })), 'image/jpeg') : resolve(new Blob(['photo'], { type: 'image/jpeg' }))));
  }
  async takePicture(options: unknown) {
    this.asked.push(['photo', options]);
    const picture = this.stream ? await this.picture() : new Blob(['photo'], { type: 'image/jpeg' });
    this.tell('shutter');
    return picture;
  }
  async startRecording(options: { createPoster?: boolean }, _storage: unknown, path: string) {
    this.asked.push(['record', options]);
    this.path = path;
    await Promise.resolve();
    this.tell('recorderstatechange', { newState: 'Started' });
    if (options.createPoster) this.tell('poster', { data: new Blob(['poster'], { type: 'image/jpeg' }) });
  }
  stopRecording() {
    if (!this.path) return;
    const path = this.path;
    this.path = '';
    const storage = (navigator as unknown as { getDeviceStorage(kind: string): { addNamed(blob: Blob, name: string): Promise<unknown> } }).getDeviceStorage('videos');
    void storage.addNamed(new Blob(['video'], { type: 'video/webm' }), path).then(() => this.tell('recorderstatechange', { newState: 'Stopped' }));
  }
  /** Its largest size is reached, or it fails. */
  breaks(newState: string) {
    this.tell('recorderstatechange', { newState });
  }
  release() {
    this.asked.push(['release']);
    this.stopRecording();
    clearInterval(this.drawing);
    this.stream?.getTracks().forEach((track) => track.stop());
    return Promise.resolve();
  }
}
export type { PretendCamera };

/** Puts cameras into the browser. Gives those that were opened, the last one last. */
export function pretendCameras(): PretendCamera[] {
  const opened: PretendCamera[] = [];
  Object.defineProperty(navigator, 'mozCameras', {
    configurable: true,
    value: {
      getCamera: (name: 'back' | 'front') => {
        opened.push(new PretendCamera(name) satisfies Control);
        return Promise.resolve({ camera: opened.at(-1) });
      },
    },
  });
  Object.defineProperty(HTMLMediaElement.prototype, 'mozSrcObject', {
    configurable: true,
    set(this: HTMLMediaElement, camera: PretendCamera | null) {
      this.srcObject = camera?.stream ?? null;
    },
  });
  return opened;
}

export async function pretendCamera(): Promise<void> {
  if ('mozCameras' in navigator) return;
  const phone = pretendWhereNeeded();
  pretendCameras();
  if (location.hash === '#pick') phone?.send('activity', pretendActivity('pick', { type: ['image/*'] }));
}
