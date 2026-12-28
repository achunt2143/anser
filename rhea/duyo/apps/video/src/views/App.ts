import { onActivity, type Activity, type Stack } from '#kit';
import { plainName, share } from '#kit/media/index.js';
import { view, type Component } from '@duyojs/duyo';

import { captionsOf, facts, films, months, type Films } from '../videos.js';
import spec from './App.view.json';
import type { CodeBehind } from './App.view.gen.js';

/** All videos by month. A tap plays one from where it was left. */
export default view(spec, {
  create() {
    this.inherited();
    this.library = films();
    this.chosen = null as Set<string> | null;
    this.activity = null as Activity | null;
    this.playing = '';
    this.onDestroy(this.library.watch(() => this.draw()));
    this.onDestroy(() => (this.library as Films).close());
    onActivity((activity) => {
      this.activity = activity;
      this.set('picking', true);
      this.draw();
    });
    this.draw();
  },

  draw() {
    if (this.destroyed) return;
    const library = this.library as Films;
    const chosen = this.chosen as Set<string> | null;
    const picking = this['picking'] as boolean;
    for (const name of chosen ?? []) if (!library.get(name)) chosen!.delete(name);
    const list = library.items;
    this.$.shelf.set('choosing', !!chosen);
    this.$.shelf.set('parts', months(list, chosen ?? new Set()));
    this.$.header.set('action', chosen || picking ? 'close' : '');
    this.$.header.setContent(chosen ? `${chosen.size} selected` : picking ? 'Select video' : 'Video');
    this.$.select.setShowing(!chosen && !picking && list.length > 0);
    this.$.tools.setShowing(!!chosen);
    this.$.about.setDisabled(chosen?.size !== 1);
    for (const button of [this.$.shareAll, this.$.deleteAll]) button.setDisabled(!chosen?.size);
    this.$.progress.setShowing(library.state === 'looking');
    this.$.progress.set('value', list.length);
    this.$.progress.set('max', list.length + library.waiting || 1);
    const none = !list.length && library.state === 'ready';
    this.$.page.setShowing(!none);
    this.$.empty.setShowing(none);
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
  videoHeld(sender: Component, event) {
    if (this['picking']) return true;
    this.chosen ??= new Set();
    return this.videoTapped(sender, event);
  },
  videoTapped(_sender: Component, { value }) {
    const name = value as string;
    const chosen = this.chosen as Set<string> | null;
    if (chosen) {
      if (!chosen.delete(name)) chosen.add(name);
      this.draw();
    } else void this.play(name);
    return true;
  },
  async play(name: string) {
    const library = this.library as Films;
    const [src, captions] = await Promise.all([library.file(name).catch(() => null), captionsOf(name)]);
    if (!src) return this.$.toast.say('The video is not there any more.');
    this.playing = name;
    library.update(name, { seen: true });
    (this.$.stack as Stack).push(
      { kind: 'Kit.Player', src, captions, label: plainName(name), from: library.get(name)?.info.at ?? 0, button: this['picking'] ? 'Done' : '', onButton: 'pickDone', onLeft: 'left' } as never,
      this,
      false,
    );
  },
  /** It goes on there next time. */
  left(_sender: Component, { value }: Record<string, unknown>) {
    (this.library as Films).update(this.playing as string, { at: value as number });
    return true;
  },
  async pickDone() {
    const { postResult } = this.activity as Activity;
    const blob = await (this.library as Films).file(this.playing as string);
    postResult({ type: blob.type, blob, name: blob.name });
  },

  aboutTapped() {
    const [name] = this.chosen as Set<string>;
    const film = (this.library as Films).get(name!);
    if (film) (this.$.stack as Stack).push({ kind: 'Kit.Facts', facts: facts(film) } as never, this);
    return true;
  },
  async shareTapped() {
    const names = [...(this.chosen as Set<string>)];
    const files = await Promise.all(names.map((name) => (this.library as Films).file(name)));
    this.chosen = null;
    this.draw();
    await share(files, names);
  },
  deleteTapped() {
    const { size } = this.chosen as Set<string>;
    this.$.sure.set('title', size > 1 ? `Delete ${size} videos?` : 'Delete video?');
    this.$.sure.set('open', true);
    return true;
  },
  async deleteConfirmed() {
    const names = [...(this.chosen as Set<string>)];
    this.chosen = null;
    const failed = (await Promise.allSettled(names.map((name) => (this.library as Films).remove(name)))).filter(({ status }) => status === 'rejected').length;
    if (failed) this.$.toast.say(`${failed} could not be deleted.`);
    this.draw();
  },
} satisfies CodeBehind & Record<string, unknown>);
