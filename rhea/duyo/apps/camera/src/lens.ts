import { storage } from '#kit';

export interface Size {
  width: number;
  height: number;
}
export type Mode = 'picture' | 'video';
export type Facing = 'back' | 'front';
export type Flash = 'auto' | 'on' | 'off';

/** The old camera interface (rhea/compat/compat-camera.js), as far as it is used here. */
export interface Control extends EventTarget {
  capabilities: { pictureSizes: Size[]; recorderProfiles: Record<string, { containerFormat?: string; video: Size }>; flashModes: string[]; sceneModes: string[]; zoomRatios: number[]; maxFocusAreas: number };
  flashMode: string;
  sceneMode: string;
  zoom: number;
  setConfiguration(options: { mode: Mode; pictureSize?: Size; recorderProfile?: string }): Promise<unknown>;
  setFocusAreas(areas: Array<{ left: number; top: number; right: number; bottom: number; weight: number }>): void;
  autoFocus(): Promise<boolean>;
  resumeContinuousFocus(): void;
  takePicture(options: { rotation: number; pictureSize?: Size }): Promise<Blob>;
  startRecording(options: { rotation: number; maxFileSizeBytes?: number; createPoster?: boolean }, storage: unknown, path: string): Promise<void>;
  stopRecording(): void;
  release(): Promise<void>;
}

/** What the user chose, kept from one time to the next. */
export interface Options {
  flash: Flash;
  /** The light beside the camera, for videos. */
  light: boolean;
  hdr: boolean;
  grid: boolean;
  /** Seconds. */
  timer: number;
  /** `4000x3000`, or nothing: as large as there is. */
  size: Record<Facing, string>;
  /** `1080p`, or nothing. */
  profile: Record<Facing, string>;
}
export const OPTIONS: Options = { flash: 'auto', light: false, hdr: false, grid: false, timer: 0, size: { back: '', front: '' }, profile: { back: '', front: '' } };

export const sizeName = ({ width, height }: Size): string => `${width}x${height}`;
/** `12 MP, 4:3`. */
export function sizeLabel({ width, height }: Size): string {
  const pixels = (width * height) / 1e6;
  const shape = [[4, 3], [16, 9], [3, 2], [1, 1], [18, 9], [11, 9]].find(([w, h]) => Math.abs(width / height - w! / h!) < 0.02);
  return `${pixels < 1 ? pixels.toFixed(1) : Math.round(pixels)} MP${shape ? `, ${shape.join(':')}` : ''}`;
}

/** How far from the finger the camera looks to be sharp, of the 2000 its picture is wide. */
const AREA = 150;
/** After this long it looks for itself again. */
const FOCUS_MS = 4000;

export type State = 'off' | 'opening' | 'ready' | 'busy' | 'recording' | 'failed';
export interface Recorded {
  name: string;
  poster: Blob | null;
}

/** The camera of the phone: one at a time is open, and it does one thing after the other. */
export class Lens {
  state: State = 'off';
  mode: Mode = 'picture';
  facing: Facing = 'back';
  control: Control | null = null;
  options: Options = OPTIONS;
  /** When a video began. */
  since = 0;
  zoom = 1;
  /** It failed because there is none. */
  missing = false;
  onshutter = () => {};
  onrecorded: (video: Recorded) => void = () => {};
  onproblem: (what: 'full' | 'failed') => void = () => {};
  private turn = 0;
  private refocus: ReturnType<typeof setTimeout> | undefined;
  private settling: Promise<unknown> = Promise.resolve();
  private watchers = new Set<() => void>();

  watch(callback: () => void): () => void {
    this.watchers.add(callback);
    return () => void this.watchers.delete(callback);
  }
  private become(state: State) {
    this.state = state;
    for (const callback of [...this.watchers]) callback();
  }

  async open(): Promise<void> {
    if (this.state !== 'off' && this.state !== 'failed') return;
    const turn = ++this.turn;
    this.become('opening');
    try {
      const { camera } = await (navigator as unknown as { mozCameras: { getCamera(name: Facing, options: object): Promise<{ camera: Control }> } }).mozCameras.getCamera(this.facing, { mode: this.mode, recorderProfile: this.options.profile[this.facing] });
      // It was closed or turned around in the meantime.
      if (turn !== this.turn) return void camera.release();
      this.control = camera;
      this.zoom = 1;
      camera.addEventListener('shutter', () => this.onshutter());
      camera.addEventListener('close', () => camera === this.control && (this.close(), this.become('failed')));
      await this.apply();
      if (turn === this.turn) this.become('ready');
    } catch (error) {
      console.warn(`The camera does not open: ${String(error)}`);
      this.missing = (error as Error).name === 'NotFoundError';
      if (turn === this.turn) this.become('failed');
    }
  }
  /** A video that is made now ends with it, and is kept. */
  close(): void {
    this.turn++;
    clearTimeout(this.refocus);
    const { control } = this;
    this.control = null;
    void control?.release();
    this.become('off');
  }
  async flip(): Promise<void> {
    this.close();
    this.facing = this.facing === 'back' ? 'front' : 'back';
    await this.open();
  }
  async setMode(mode: Mode): Promise<void> {
    this.mode = mode;
    await this.apply();
  }

  // ---- What this camera can do ----
  get sizes(): Size[] {
    return this.control?.capabilities.pictureSizes ?? [];
  }
  get profiles(): string[] {
    return Object.keys(this.control?.capabilities.recorderProfiles ?? {});
  }
  get size(): Size | undefined {
    return this.sizes.find((size) => sizeName(size) === this.options.size[this.facing]) ?? this.sizes[0];
  }
  get profile(): string | undefined {
    const wanted = this.options.profile[this.facing];
    return this.profiles.includes(wanted) ? wanted : this.profiles[0];
  }
  get ending(): string {
    return this.control?.capabilities.recorderProfiles[this.profile ?? '']?.containerFormat || videoEnding();
  }
  get flashes(): Flash[] {
    const modes = this.control?.capabilities.flashModes ?? [];
    return (['auto', 'on', 'off'] as const).filter((mode) => modes.includes(mode) && modes.includes('on'));
  }
  get hasLight(): boolean {
    return !!this.control?.capabilities.flashModes.includes('torch');
  }
  get hasHdr(): boolean {
    return !!this.control?.capabilities.sceneModes.includes('hdr');
  }

  /** Makes the camera do as the options say. */
  async apply(): Promise<void> {
    const { control, options, mode } = this;
    if (!control) return;
    const picture = mode === 'picture';
    const hdr = picture && options.hdr && this.hasHdr;
    if (this.hasHdr) control.sceneMode = hdr ? 'hdr' : 'auto';
    // Several pictures in one and a flash do not go together.
    const flash = hdr || !this.flashes.length ? 'off' : this.flashes.includes(options.flash) ? options.flash : 'off';
    control.flashMode = picture ? flash : options.light && this.hasLight ? 'torch' : 'off';
    // Another size of video takes the phone some seconds, and nothing can be taken in them.
    const ready = this.state === 'ready';
    if (ready) this.become('busy');
    let last = (this.settling = Promise.allSettled([
      this.settling,
      control.setConfiguration({ mode, ...(this.size && { pictureSize: this.size }), ...(this.profile && { recorderProfile: this.profile }) }),
    ]));
    await last;
    if (!ready) return;
    while (last !== this.settling) await (last = this.settling as typeof last);
    if (control === this.control) this.become('ready');
  }

  /** The nearest the camera can do. */
  setZoom(wanted: number): void {
    const { control } = this;
    if (!control) return;
    const near = control.capabilities.zoomRatios.reduce((best, one) => (Math.abs(one - wanted) < Math.abs(best - wanted) ? one : best), 1);
    if (near === this.zoom) return;
    this.zoom = control.zoom = near;
    this.become(this.state);
  }

  /** Looks at a place of the upright picture, from 0 to 1. Says whether it is sharp, or null where the camera cannot. */
  async focus(x: number, y: number): Promise<boolean | null> {
    const { control } = this;
    if (!control?.capabilities.maxFocusAreas) return null;
    clearTimeout(this.refocus);
    const [across, down] = [x, y].map((at) => Math.round(Math.max(AREA - 1000, Math.min(1000 - AREA, at * 2000 - 1000)))) as [number, number];
    control.setFocusAreas([{ left: across - AREA, right: across + AREA, top: down - AREA, bottom: down + AREA, weight: 1 }]);
    const sharp = await control.autoFocus().catch(() => false);
    if (control === this.control) this.refocus = setTimeout(() => this.lookAround(), FOCUS_MS);
    return sharp;
  }
  private lookAround() {
    clearTimeout(this.refocus);
    this.control?.setFocusAreas([]);
    this.control?.resumeContinuousFocus();
  }

  /** `turn` is how the phone is held. The front camera looks the other way, so it turns the other way, too. */
  private rotation(turn: number) {
    return this.facing === 'front' ? (360 - turn) % 360 : turn;
  }

  async photo(turn: number): Promise<Blob> {
    const { control } = this;
    if (this.state !== 'ready' || !control) throw new Error('The camera is not ready.');
    this.become('busy');
    try {
      return await control.takePicture({ rotation: this.rotation(turn), ...(this.size && { pictureSize: this.size }) });
    } finally {
      if (control === this.control) {
        this.lookAround();
        this.become('ready');
      }
    }
  }

  async record(name: string, turn: number, most: number, poster: boolean): Promise<void> {
    const { control } = this;
    if (this.state !== 'ready' || !control) throw new Error('The camera is not ready.');
    this.become('busy');
    let failed = false;
    let first: Blob | null = null;
    // Listened to until the end, though the camera may be closed before.
    const told = (event: Event) => {
      const { newState } = event as Event & { newState: string };
      if (newState === 'FileSizeLimitReached') this.onproblem('full');
      if (newState === 'MediaRecorderFailed') failed = true;
      if (newState !== 'Stopped') return;
      control.removeEventListener('recorderstatechange', told);
      if (control === this.control) this.become('ready');
      if (failed) this.onproblem('failed');
      else this.onrecorded({ name, poster: first });
    };
    control.addEventListener('recorderstatechange', told);
    control.addEventListener('poster', (event) => (first = (event as Event & { data: Blob }).data), { once: true });
    try {
      await control.startRecording({ rotation: this.rotation(turn), maxFileSizeBytes: most, createPoster: poster }, storage('videos'), name);
      if (control !== this.control) return;
      this.since = Date.now();
      this.become('recording');
    } catch (error) {
      control.removeEventListener('recorderstatechange', told);
      if (control === this.control) this.become('ready');
      throw error;
    }
  }
  stop(): void {
    if (this.state !== 'recording') return;
    this.become('busy');
    this.control?.stopRecording();
  }
}

/** How the phone's engine writes videos: the ending that belongs to it. */
export const videoEnding = (): string => (MediaRecorder.isTypeSupported('video/mp4;codecs=avc1,mp4a.40.2') ? 'mp4' : 'webm');
