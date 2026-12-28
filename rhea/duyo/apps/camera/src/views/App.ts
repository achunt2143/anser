import { activity as ask, answer, onActivity, onMessage, onShown, playSound, settings, stayAwake, storage, type Activity, type Stack } from '#kit';
import { kept } from '#kit/db.js';
import { drawn, middle } from '#kit/media/drawn.js';
import { lengthText } from '#kit/media/index.js';
import { view, type Component } from '@duyojs/duyo';

import startSound from '../../sounds/camcorder_start.opus';
import endSound from '../../sounds/camcorder_end.opus';
import countSound from '../../sounds/countdown.opus';
import shutterSound from '../../sounds/shutter.opus';
import type { Spot } from '../finder.js';
import { onHeld, type Held } from '../held.js';
import { Lens, OPTIONS, videoEnding, type Mode, type Options } from '../lens.js';
import { nextName } from '../names.js';
import { fileOf, look, type Taken } from '../taken.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';
import './Options.js';
import './Taken.js';

interface Wanted {
  type?: string | string[];
  width?: number;
  height?: number;
  maxFileSizeBytes?: number;
}
const FLASH = { auto: 'Flash: automatic', on: 'Flash: on', off: 'Flash: off' };
/** Kept free, so that the phone goes on working. */
const SPARE = 20 * 1024 * 1024;
/** A photo takes no more than this. */
const PHOTO = 12 * 1024 * 1024;
/** A held volume button comes again and again. */
const KEY_MS = 600;
const WARNINGS = [15, 10, 6];
const EMPTY = 5;

export default view(spec, {
  create() {
    this.inherited();
    const lens = new Lens();
    this.lens = lens;
    this.held = 0 as Held;
    this.angle = 0;
    this.taken = [] as Taken[];
    this.left = 0;
    this.key = 0;
    this.sounds = true;
    this.activity = null as Activity<Wanted> | null;
    this.modes = ['picture', 'video'] as Mode[];
    this.$.cancel.setShowing(!!this['picking']);
    this.$.last.setShowing(!this['picking']);
    lens.onshutter = () => this.shutter();
    lens.onrecorded = ({ name, poster }) => {
      this.sound(endSound);
      this.poster = poster;
      void this.add('videos', name);
    };
    lens.onproblem = (what) => this.$.toast.say(what === 'full' ? 'The video is as large as it can be.' : 'The video could not be saved.');
    this.onDestroy(lens.watch(() => this.draw()));
    this.onDestroy(settings.watch('camera.sound.enabled', true, (on) => (this.sounds = on)));
    this.onDestroy(onHeld((held) => this.turned(held)));
    this.onDestroy(onShown((shown) => (shown ? void lens.open() : this.rest())));
    this.onDestroy(() => this.rest());
    // The app turns its buttons itself: a screen that turns would only stop the picture.
    (window.screen as unknown as { mozLockOrientation?(way: string): boolean }).mozLockOrientation?.('default');
    onActivity<Wanted>((activity) => this.asked(activity));
    onMessage<{ keyword: string; port: { onmessage: (() => void) | null } }>('connection', ({ keyword, port }) => {
      if (keyword === 'volume-keys') port.onmessage = () => this.keyPressed();
    });
    void this.watchBattery();
    this.draw();
    void this.begin();
  },
  async begin() {
    const lens = this.lens as Lens;
    const options = await kept.get<Partial<Options>>('camera.options', {}).catch(() => ({}));
    // A self-timer that was left on is a surprise the next time.
    lens.options = { ...OPTIONS, ...options, timer: 0 };
    if (document.visibilityState === 'visible') await lens.open();
  },
  /** Not in view: nothing goes on, and other apps may have the camera. */
  rest() {
    this.uncount();
    (this.lens as Lens).close();
  },

  // ---- What is shown ----
  draw() {
    if (this.destroyed) return;
    const lens = this.lens as Lens;
    const { state, mode, options, facing } = lens;
    const recording = state === 'recording';
    const quiet = recording || !!this.left;
    this.$.finder.set('control', lens.control);
    this.$.finder.set('mirrored', facing === 'front');
    this.$.finder.set('grid', options.grid);
    this.$.finder.set('zoom', lens.zoom);
    const picture = mode === 'picture';
    const flash = options.hdr && lens.hasHdr ? 'off' : options.flash;
    this.$.flash.set('icon', picture ? { auto: 'flash-auto', on: 'flash', off: 'flash-off' }[flash] : options.light ? 'flash' : 'flash-off');
    this.$.flash.set('label', picture ? FLASH[flash] : options.light ? 'Light: on' : 'Light: off');
    const lit = picture ? lens.flashes.length > 0 : lens.hasLight;
    // Its place stays, so that the others do not move.
    this.$.flash.setAttributes({ 'data-none': lit && !this.left ? undefined : '' } as never);
    this.$.flash.setDisabled(!lit || !!this.left);
    this.$.flip.set('label', facing === 'back' ? 'Front camera' : 'Back camera');
    for (const part of [this.$.flip, this.$.options]) part.setAttributes({ 'data-none': quiet || state === 'failed' ? '' : undefined } as never);
    // Its place stays, too: the shutter is in the middle.
    this.$.other.setAttributes({ 'data-none': quiet || state === 'failed' || (this.modes as Mode[]).length < 2 ? '' : undefined } as never);
    this.$.other.set('icon', picture ? 'video' : 'camera');
    this.$.other.set('label', picture ? 'Video camera' : 'Photo camera');
    this.$.other.setDisabled((this.modes as Mode[]).length < 2);
    this.$.shutter.set('mode', mode);
    this.$.shutter.set('active', quiet);
    this.$.shutter.set('disabled', !['ready', 'recording'].includes(state));
    this.$.last.set('picture', (this.taken as Taken[])[0]?.small ?? null);
    this.$.last.set('what', (this.taken as Taken[])[0]?.kind ?? '');
    this.$.hdr.setShowing(picture && options.hdr && lens.hasHdr);
    this.$.timer.setShowing(options.timer > 0 && !quiet);
    this.$.timer.setContent(`${options.timer} s`);
    this.$.near.setShowing(lens.zoom > 1);
    this.$.near.setContent(`${lens.zoom.toFixed(1)}×`);
    this.$.count.setShowing(!!this.left);
    this.$.count.setContent(String(this.left || ''));
    this.$.clock.setShowing(recording);
    if (recording) this.tick();
    if (recording !== !!this.lit) {
      (this.lit as (() => void) | undefined)?.();
      this.lit = recording ? stayAwake('screen') : undefined;
      // Whoever records sees and hears that it has begun; the beep is not in the video.
      if (recording) this.buzz();
    }
    const failed = state === 'failed';
    this.$.problem.setShowing(failed);
    this.$.problem.set('content', !failed ? '' : lens.missing ? 'No camera' : 'The camera does not open');
    this.$.problem.set('detail', !failed ? '' : lens.missing ? 'This device has none, or it is not connected.' : 'Another app may be using it. Tap to try again.');
  },
  tick() {
    clearTimeout(this.ticking as ReturnType<typeof setTimeout>);
    const lens = this.lens as Lens;
    if (this.destroyed || lens.state !== 'recording') return;
    const passed = Date.now() - lens.since;
    this.$.clock.setContent(lengthText(Math.floor(passed / 1000)));
    this.ticking = setTimeout(() => this.tick(), 1000 - (passed % 1000));
  },
  /** The buttons stand upright however the phone is held, and turn there the shorter way. */
  turned(held: Held) {
    this.held = held;
    this.angle = held === 180 ? ((this.angle as number) > 0 ? 180 : -180) : held === 270 ? 90 : -held;
    this.setAttributes({ 'data-turn': String(this.angle) } as never);
  },
  sound(source: string) {
    if (this.sounds) playSound(source, 'notification');
  },
  shutter() {
    this.sound(shutterSound);
    this.$.finder.set('taken', (this.$.finder.get('taken') as number) + 1);
  },
  buzz() {
    navigator.vibrate?.(40);
  },

  // ---- Taking ----
  pressed() {
    const lens = this.lens as Lens;
    if (this.left) this.uncount();
    else if (lens.state === 'recording') lens.stop();
    else if (lens.state === 'ready') {
      if (lens.options.timer) this.count(lens.options.timer);
      else void this.take();
    }
    return true;
  },
  keyPressed() {
    const again = Date.now() - (this.key as number) < KEY_MS;
    this.key = Date.now();
    // Over the viewfinder there may be a page, on which nobody expects a photo.
    if (!again && !(this.$.stack as Stack & { pages: unknown[] }).pages.length) this.pressed();
  },
  count(left: number) {
    this.left = left;
    this.draw();
    if (!left) return void this.take();
    this.sound(countSound);
    this.counting = setTimeout(() => this.count(left - 1), 1000);
  },
  uncount() {
    clearTimeout(this.counting as ReturnType<typeof setTimeout>);
    this.left = 0;
    this.draw();
  },
  async take() {
    const lens = this.lens as Lens;
    const picture = lens.mode === 'picture';
    const free = (await answer(storage(picture ? 'pictures' : 'videos').freeSpace()).catch(() => Infinity)) - SPARE;
    if (free < PHOTO) return this.$.toast.say('There is no room left on the phone. Delete some photos, videos or apps.');
    try {
      if (picture) {
        const blob = await lens.photo(this.held as Held);
        const name = await nextName('pictures', 'jpg');
        await answer(storage('pictures').addNamed(blob, name));
        await this.add('pictures', name);
      } else {
        const asked = (this.activity as Activity<Wanted> | null)?.source.data.maxFileSizeBytes ?? Infinity;
        this.sound(startSound);
        await lens.record(await nextName('videos', videoEnding()), this.held as Held, Math.floor(Math.min(asked, free, 4e9)), !!this['picking']);
      }
    } catch (error) {
      console.warn(`Nothing was taken: ${String(error)}`);
      this.$.toast.say(picture ? 'The photo could not be taken.' : 'The video could not be taken.');
      // Whatever it was: a camera that failed is better started anew.
      if (!this.destroyed && lens.state === 'ready') {
        lens.close();
        void lens.open();
      }
    }
  },
  /** Something new is there. */
  async add(kind: Taken['kind'], name: string) {
    const one = await look(kind, name).catch((): Taken => ({ kind, name, width: 1080, height: 1920, small: null }));
    if (this.destroyed) return;
    this.taken = [one, ...(this.taken as Taken[])];
    this.draw();
    if (this['picking']) this.show([one]);
  },

  // ---- What was taken ----
  show(items: Taken[]) {
    this.page = (this.$.stack as Stack).push(
      { kind: 'Camera.Taken', items, asked: this['picking'], secure: this['secure'], onPlay: 'playAsked', onDelete: 'deleteAsked', onGallery: 'galleryAsked', onChosen: 'chosen', onClosed: this['picking'] ? 'retake' : 'pageClosed' } as never,
      this,
    );
  },
  lastTapped() {
    this.show(this.taken as Taken[]);
    return true;
  },
  pageClosed() {
    return false; // the stack takes it away
  },
  async playAsked(_sender: Component, { value }: Record<string, unknown>) {
    const src = await fileOf(value as Taken).catch(() => null);
    if (src) (this.$.stack as Stack).push({ kind: 'Kit.Player', src } as never, this);
  },
  async deleteAsked(_sender: Component, { value }: Record<string, unknown>) {
    const { kind, name } = value as Taken;
    try {
      await answer(storage(kind).delete(name));
    } catch {
      return this.$.toast.say('It could not be deleted.');
    }
    this.taken = (this.taken as Taken[]).filter((one) => one !== value);
    (this.page as Component).set('items', this.taken);
    this.draw();
  },
  galleryAsked() {
    void ask('browse', { type: 'photos' }).catch(() => {});
    return true;
  },

  // ---- Buttons ----
  flashTapped() {
    const { mode, options, flashes } = this.lens as Lens;
    if (mode === 'video') void this.change({ light: !options.light });
    // A flash and HDR do not go together: whoever wants the one gives up the other.
    else if (options.hdr && (this.lens as Lens).hasHdr) void this.change({ hdr: false, flash: flashes[0]! });
    else void this.change({ flash: flashes[(flashes.indexOf(options.flash) + 1) % flashes.length]! });
    return true;
  },
  async change(change: Partial<Options>) {
    const lens = this.lens as Lens;
    lens.options = { ...lens.options, ...change };
    this.draw();
    await kept.set('camera.options', lens.options).catch(() => {});
    await lens.apply();
  },
  flipTapped() {
    this.$.finder.set('spot', null);
    if (!['busy', 'recording', 'opening'].includes((this.lens as Lens).state)) void (this.lens as Lens).flip();
    return true;
  },
  modeTapped() {
    const lens = this.lens as Lens;
    if (lens.state === 'ready') void lens.setMode(lens.mode === 'picture' ? 'video' : 'picture');
    return true;
  },
  optionsTapped() {
    if ((this.lens as Lens).control) (this.$.stack as Stack).push({ kind: 'Camera.Options', lens: this.lens, onChosen: 'optionChosen' } as never, this);
    return true;
  },
  optionChosen(_sender: Component, { value }: Record<string, unknown>) {
    void this.change(value as Partial<Options>);
    return true;
  },
  async spotTapped(_sender, { value }) {
    const lens = this.lens as Lens;
    if (lens.state === 'failed') return void lens.open();
    if (!lens.control?.capabilities.maxFocusAreas || lens.state !== 'ready') return;
    const { x, y } = value as { x: number; y: number };
    const spot: Spot = { x, y, state: 'looking' };
    this.$.finder.set('spot', spot);
    const sharp = await lens.focus(lens.facing === 'front' ? 1 - x : x, y);
    if (this.destroyed || this.$.finder.get('spot') !== spot) return;
    const after: Spot = { ...spot, state: sharp ? 'sharp' : 'blurred' };
    this.$.finder.set('spot', after);
    setTimeout(() => !this.destroyed && this.$.finder.get('spot') === after && this.$.finder.set('spot', null), 1500);
  },
  zoomed(_sender, { value }) {
    (this.lens as Lens).setZoom(value as number);
    return true;
  },

  // ---- For another app ----
  asked(activity: Activity<Wanted>) {
    const { name, data } = activity.source;
    const types = ([] as string[]).concat(data.type ?? []);
    const lens = this.lens as Lens;
    if (name === 'pick') {
      this.activity = activity;
      this.modes = (['picture', 'video'] as const).filter((mode) => !types.length || types.some((type) => type.startsWith(mode === 'picture' ? 'image/' : 'video/')));
      void lens.setMode((this.modes as Mode[])[0]!);
    } else {
      (this.$.stack as Stack).clear();
      if (lens.state !== 'recording') void lens.setMode(types.includes('videos') ? 'video' : 'picture');
    }
  },
  cancelTapped() {
    (this.activity as Activity | null)?.postError('pick cancelled');
    this.activity = null;
    return true;
  },
  /** It was no good: it goes, and the camera is there again. */
  retake() {
    const [one] = this.taken as Taken[];
    this.taken = [];
    if (one) void answer(storage(one.kind).delete(one.name)).catch(() => {});
    return false; // the stack takes the page away
  },
  async chosen(_sender: Component, { value }: Record<string, unknown>) {
    const one = value as Taken;
    if (!this.activity) return;
    const { source, postResult } = this.activity as Activity<Wanted>;
    const { width, height, maxFileSizeBytes: bytes } = source.data;
    this.activity = null;
    const file = await fileOf(one);
    if (one.kind === 'videos') return postResult({ type: file.type, blob: file, name: file.name, poster: this.poster });
    const blob = await drawn(file, { bytes, type: 'image/jpeg', ...(width && height ? { part: middle(width / height, one), size: { width, height } } : {}) });
    postResult({ type: blob.type, blob, name: file.name });
  },

  // ---- Battery ----
  async watchBattery() {
    const battery = await (navigator as unknown as { getBattery?(): Promise<EventTarget & { level: number; charging: boolean }> }).getBattery?.().catch(() => undefined);
    if (!battery || this.destroyed) return;
    let warned = 100;
    const heard = () => {
      const level = Math.round(battery.level * 100);
      if (battery.charging) warned = 100;
      const step = battery.charging ? undefined : WARNINGS.filter((one) => level <= one).at(-1);
      if (step !== undefined && step < warned) {
        warned = step;
        this.$.toast.say(`The battery is at ${level} %.`);
      }
      if (!battery.charging && level <= EMPTY && (this.lens as Lens).state === 'recording') {
        (this.lens as Lens).stop();
        this.$.toast.say('The battery is almost empty. The video ends here.');
      }
    };
    heard();
    battery.addEventListener('levelchange', heard);
    battery.addEventListener('chargingchange', heard);
    this.onDestroy(() => {
      battery.removeEventListener('levelchange', heard);
      battery.removeEventListener('chargingchange', heard);
    });
  },
} satisfies CodeBehind & Record<string, unknown>);
