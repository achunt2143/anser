import { dayText, sizeText, timeText } from '#kit';
import { fileName, lengthText, share, type FrameItem } from '#kit/media/index.js';
import { view } from '@duyojs/duyo';

import { inOrder, taken, type Photo, type Photos } from '../photos.js';
import spec from './View.view.json';
import type { CodeBehind } from './View.view.gen.js';

/** What the camera wrote, and what the file says. */
export function facts({ name, type, size, info, ...photo }: Photo): Array<[string, string]> {
  const when = new Date(taken({ name, type, size, info, ...photo }));
  const { exposure, aperture, iso, flash, focal } = info;
  return [
    ['Name', fileName(name)],
    ['Date taken', `${when.toLocaleDateString(undefined, { dateStyle: 'long' })}, ${timeText(when)}`],
    ['Size', sizeText(size)],
    [photo.kind === 'videos' ? 'Video type' : 'Image type', type],
    ['Resolution', `${info.width} × ${info.height}`],
    ['Length', info.length === undefined ? '' : lengthText(info.length)],
    ['Aperture', aperture ? `f/${Math.round(aperture * 10) / 10}` : ''],
    ['Shutter speed', exposure ? `${exposure < 0.5 ? `1/${Math.round(1 / exposure)}` : Math.round(exposure * 10) / 10} s` : ''],
    ['ISO', iso ? String(iso) : ''],
    ['Flash', flash === undefined ? '' : flash ? 'On' : 'Off'],
    ['Focal length', focal ? `${Math.round(focal * 10) / 10} mm` : ''],
  ];
}

/** One picture over the whole screen, with the others beside it. */
export default view(spec, {
  create() {
    this.inherited();
    this.$.frames.set('load', (name: string) => (this['library'] as Photos).file(name));
    this.onDestroy((this['library'] as Photos).watch(() => this.draw()));
    this.draw();
  },
  now(): Photo | undefined {
    return (this['library'] as Photos).get(this['photo'] as string);
  },
  draw() {
    if (this.destroyed) return;
    const list = inOrder((this['library'] as Photos).items);
    const frames = this.$.frames;
    // The one that was shown is gone: the next one takes its place.
    if (!this.now() && list.length) this.set('photo', list[Math.min(frames.get('index') as number, list.length - 1)]!.name);
    if (!list.length) return void this.doClosed({});
    const items: FrameItem[] = list.map(({ name, kind, info }) => ({ id: name, label: fileName(name), width: info.width, height: info.height, small: info.small, video: kind === 'videos' }));
    frames.set('items', items);
    frames.set('index', list.findIndex(({ name }) => name === this['photo']));
    const now = this.now() as Photo;
    this.$.header.setContent(dayText(new Date(taken(now))));
    this.$.edit.setDisabled(now.kind === 'videos');
  },
  frameChanged(_sender, { value }) {
    this.set('photo', (this.$.frames.get('items') as FrameItem[])[value as number]!.id);
    this.draw();
    return true;
  },
  /** The picture alone, or with what can be done with it. */
  photoTapped() {
    this.alone = !this.alone;
    for (const part of [this.$.top, this.$.bottom]) part.setAttributes({ 'data-away': this.alone ? '' : undefined } as never);
    return true;
  },
  photoFailed(_sender, { value }) {
    if (value === this['photo']) this.doProblem({ value: 'This photo cannot be shown.' });
    return true;
  },
  playTapped() {
    this.doPlay({ value: this.now() });
    return true;
  },
  editTapped() {
    this.doEdit({ value: this.now() });
    return true;
  },
  aboutTapped() {
    this.doAbout({ value: facts(this.now() as Photo) });
    return true;
  },
  async shareTapped() {
    const { name } = this.now() as Photo;
    await share([await (this['library'] as Photos).file(name)], [name]);
  },
  deleteTapped() {
    this.$.sure.set('title', (this.now() as Photo).kind === 'videos' ? 'Delete video?' : 'Delete photo?');
    this.$.sure.set('open', true);
    return true;
  },
  deleteConfirmed() {
    (this['library'] as Photos).remove(this['photo'] as string).catch(() => this.doProblem({ value: 'It could not be deleted.' }));
    return true;
  },
  backTapped() {
    this.doClosed({});
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
