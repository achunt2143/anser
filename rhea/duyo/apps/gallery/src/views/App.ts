import { activity as ask, onActivity, type Activity, type Stack } from '#kit';
import { save, share } from '#kit/media/index.js';
import { view, type Component } from '@duyojs/duyo';

import type { Output } from '../edit.js';
import { drawn } from '../edit.js';
import { inOrder, months, photos, type Photo, type Photos } from '../photos.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';
import './Cut.js';
import './Edit.js';
import './View.js';

/** What another app wants of a picture. */
interface Wanted {
  type?: string | string[];
  width?: number;
  height?: number;
  nocrop?: boolean;
  maxFileSizeBytes?: number;
}

/** All pictures by month. From here one looks at one of them, or chooses several, or gives one to another app. */
export default view(spec, {
  create() {
    this.inherited();
    this.library = photos();
    this.chosen = null as Set<string> | null;
    this.activity = null as Activity<Wanted> | null;
    this.onDestroy(this.library.watch(() => this.draw()));
    this.onDestroy(() => (this.library as Photos).close());
    onActivity<Wanted>((activity) => this.asked(activity));
    this.draw();
  },
  asked(activity: Activity<Wanted>) {
    if (activity.source.name === 'browse') return (this.$.stack as Stack).clear();
    this.activity = activity;
    this.set('picking', true);
    this.draw();
  },

  draw() {
    if (this.destroyed) return;
    const library = this.library as Photos;
    const chosen = this.chosen as Set<string> | null;
    const picking = this['picking'] as boolean;
    // A video is no picture for another app.
    const list = inOrder(library.items).filter(({ kind }) => !picking || kind === 'pictures');
    for (const name of chosen ?? []) if (!library.get(name)) chosen!.delete(name);
    const [header, shelf, empty] = [this.$.header, this.$.shelf, this.$.empty];
    shelf.set('choosing', !!chosen);
    shelf.set('parts', months(list, chosen ?? new Set()));
    header.set('action', chosen || picking ? 'close' : '');
    header.setContent(chosen ? `${chosen.size} selected` : picking ? 'Select photo' : 'Gallery');
    this.$.select.setShowing(!chosen && !picking && list.length > 0);
    this.$.camera.setShowing(!chosen && !picking);
    this.$.tools.setShowing(!!chosen);
    for (const button of [this.$.shareAll, this.$.deleteAll]) button.setDisabled(!chosen?.size);
    this.$.progress.setShowing(library.state === 'looking');
    this.$.progress.set('value', list.length);
    this.$.progress.set('max', list.length + library.waiting || 1);
    const none = !list.length && library.state === 'ready';
    this.$.page.setShowing(!none);
    empty.set('content', picking ? 'No photos' : 'No photos or videos');
    empty.set('detail', 'Use the Camera app to get started.');
    this.$.toCamera.setShowing(!picking);
    empty.setShowing(none);
  },

  headerTapped() {
    if (this.chosen) {
      this.chosen = null;
      this.draw();
    } else (this.activity as Activity | null)?.postError('pick cancelled');
    return true;
  },
  selectTapped() {
    this.chosen = new Set();
    this.draw();
    return true;
  },
  photoHeld(_sender, { value }) {
    if (this['picking']) return true;
    this.chosen ??= new Set();
    return this.photoTapped(_sender, { value });
  },
  photoTapped(_sender, { value }) {
    const name = value as string;
    const chosen = this.chosen as Set<string> | null;
    if (chosen) {
      if (!chosen.delete(name)) chosen.add(name);
      this.draw();
    } else if (this['picking']) void this.pick(name);
    else
      (this.$.stack as Stack).push(
        { kind: 'Gallery.View', library: this.library, photo: name, onEdit: 'editAsked', onAbout: 'aboutAsked', onPlay: 'playAsked', onProblem: 'problemSaid' } as never,
        this,
        false,
      );
    return true;
  },

  async pick(name: string) {
    const { width, height, nocrop } = (this.activity as Activity<Wanted> | null)?.source.data ?? {};
    const file = await (this.library as Photos).file(name).catch(() => null);
    if (!file) return this.$.toast.say('The photo is not there any more.');
    this.picked = name;
    this.file = file;
    if (nocrop) return this.give({});
    (this.$.stack as Stack).push({ kind: 'Gallery.Cut', file, wanted: width && height ? { width, height } : null, onDone: 'cutDone' } as never, this);
  },
  cutDone(_sender: Component, { value }: Record<string, unknown>) {
    void this.give({ part: value as Output['part'] });
    return true;
  },
  async give({ part }: Pick<Output, 'part'>) {
    const { source, postResult } = this.activity as Activity<Wanted>;
    const { type, width, height, maxFileSizeBytes: bytes } = source.data;
    const file = this.file as File;
    // The type it has, if that will do, or one of those that will.
    const types = ([] as string[]).concat(type ?? 'image/*');
    const will = types.includes('image/*') || types.includes(file.type) ? file.type : types.includes('image/png') && !types.includes('image/jpeg') ? 'image/png' : 'image/jpeg';
    try {
      const blob = await drawn(file, { part, bytes, type: ['image/jpeg', 'image/png'].includes(will) || (part && part.width * part.height > 0.99 && !width) ? will : 'image/jpeg', ...(width && height ? { size: { width, height } } : {}) });
      this.activity = null;
      postResult({ name: file.name, type: blob.type, blob });
    } catch (error) {
      this.$.toast.say(`The photo cannot be used. ${(error as Error).message}`);
    }
  },

  cameraTapped() {
    void ask('record', { type: 'photos' }).catch(() => this.$.toast.say('The camera does not open.'));
    return true;
  },
  async shareTapped() {
    const names = [...(this.chosen as Set<string>)];
    const files = await Promise.all(names.map((name) => (this.library as Photos).file(name)));
    this.chosen = null;
    this.draw();
    await share(files, names);
  },
  deleteTapped() {
    const names = [...(this.chosen as Set<string>)];
    const kind = (this.library as Photos).get(names[0]!)?.kind;
    this.$.sure.set('title', names.length > 1 ? `Delete ${names.length} items?` : `Delete ${kind === 'videos' ? 'video' : 'photo'}?`);
    this.$.sure.set('open', true);
    return true;
  },
  async deleteConfirmed() {
    const names = [...(this.chosen as Set<string>)];
    this.chosen = null;
    const failed = (await Promise.allSettled(names.map((name) => (this.library as Photos).remove(name)))).filter(({ status }) => status === 'rejected').length;
    if (failed) this.$.toast.say(`${failed} could not be deleted.`);
    this.draw();
  },

  // ---- What the pages above ask for ----
  aboutAsked(_sender: Component, { value }: Record<string, unknown>) {
    (this.$.stack as Stack).push({ kind: 'Kit.Facts', facts: value } as never, this);
    return true;
  },
  async editAsked(_sender: Component, { value }: Record<string, unknown>) {
    const photo = value as Photo;
    this.editing = photo.name;
    const file = await (this.library as Photos).file(photo.name);
    (this.$.stack as Stack).push({ kind: 'Gallery.Edit', file, onSaved: 'editSaved' } as never, this, false);
  },
  async editSaved(sender: Component, { value }: Record<string, unknown>) {
    try {
      await save('pictures', (this.editing as string).replace(/\.(?!jpe?g$|png$)[^.]+$/i, '.jpg'), value as Blob);
      (this.$.stack as Stack).pop(sender);
      this.$.toast.say('New copy saved.');
    } catch (error) {
      this.$.toast.say(`It is not saved. ${(error as Error).message}`);
      sender['again']?.();
    }
    return true;
  },
  async playAsked(_sender: Component, { value }: Record<string, unknown>) {
    const photo = value as Photo;
    const src = await (this.library as Photos).file(photo.name);
    (this.$.stack as Stack).push({ kind: 'Kit.Player', src, label: new Date(photo.date).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) } as never, this, false);
  },
  problemSaid(_sender: Component, { value }: Record<string, unknown>) {
    this.$.toast.say(value as string);
    return true;
  },
} satisfies CodeBehind & Record<string, unknown>);
