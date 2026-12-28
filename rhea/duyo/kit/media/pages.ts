import { kind, type Component } from '@duyojs/duyo';

import { activity, answer, stayAwake, storage, type FileKind } from '../phone.js';

const turnable = (): { mozLockOrientation?(way: string): boolean; mozUnlockOrientation?(): void } => window.screen as never;

/** A page that plays one video, over its whole height. Its arrow raises `onClosed`, on which a stack takes it away. */
kind({
  name: 'Kit.Player',
  kind: 'duyo.Control',
  classes: 'kit-player',
  published: { src: null, label: '', from: 0, captions: null, button: '' },
  events: { onClosed: '', onButton: '', onLeft: '', onEnded: '', onFailed: '' },
  components: [
    { name: 'film', kind: 'rhea.Player', onChrome: 'chromeChanged', onPlaying: 'playingChanged', onFailed: 'filmFailed' },
    {
      name: 'top',
      classes: 'kit-over',
      components: [{ name: 'header', kind: 'rhea.Header', over: true, action: 'back', onAction: 'backTapped', components: [{ name: 'button', kind: 'rhea.HeaderButton', ontap: 'buttonTapped' }, { kind: 'rhea.HeaderButton', icon: 'turn', attributes: { 'aria-label': 'Turn the screen' }, ontap: 'turnTapped' }] }],
    },
    { name: 'problem', kind: 'rhea.Empty', classes: 'kit-problem', appIcon: 'video', showing: false },
  ],
  create() {
    this.inherited();
    this['turned'] = false;
    this['releaseAwake'] = undefined as (() => void) | undefined;
    for (const name of ['src', 'label', 'from', 'captions', 'button']) this[`${name}Changed`]();
    const markChannel = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLVideoElement)) return;
      const host = document.querySelector(`[data-duyo-id="${this.id}"]`);
      if (host?.contains(target)) (target as unknown as { mozAudioChannelType: string }).mozAudioChannelType = 'content';
    };
    document.addEventListener('loadstart', markChannel, true);
    document.addEventListener('loadedmetadata', markChannel, true);
    this.onDestroy(() => {
      document.removeEventListener('loadstart', markChannel, true);
      document.removeEventListener('loadedmetadata', markChannel, true);
      (this['releaseAwake'] as (() => void) | undefined)?.();
      this['releaseAwake'] = undefined;
      if (this['turned']) turnable().mozUnlockOrientation?.();
    });
  },
  srcChanged() {
    this.$['film']!.set('src', this['src']);
  },
  labelChanged() {
    this.$['film']!.set('label', this['label']);
    this.$['header']!.setContent(this['label'] as string);
  },
  fromChanged() {
    this.$['film']!.set('from', this['from']);
  },
  /** What else can be done with it, in a word. */
  buttonChanged() {
    this.$['button']!.setContent(this['button'] as string);
    this.$['button']!.setShowing(!!this['button']);
  },
  buttonTapped() {
    (this as Component & { doButton(event: object): void }).doButton({});
    return true;
  },
  captionsChanged() {
    this.$['film']!.set('captions', this['captions']);
  },
  chromeChanged(_sender: Component, { value }: Record<string, unknown>) {
    this.$['top']!.setAttributes({ 'data-away': value ? undefined : '' } as never);
    return true;
  },
  playingChanged(_sender: Component, { value }: Record<string, unknown>) {
    (this['releaseAwake'] as (() => void) | undefined)?.();
    this['releaseAwake'] = value ? stayAwake('screen') : undefined;
    return true;
  },
  /** A film is wider than it is high, and so is the screen when it is turned. */
  turnTapped() {
    this['turned'] = !this['turned'];
    if (this['turned']) turnable().mozLockOrientation?.('landscape');
    else turnable().mozUnlockOrientation?.();
    return true;
  },
  filmFailed(_sender: Component, { value }: Record<string, unknown>) {
    const why = value === 'network' ? 'It cannot be loaded.' : value === 'type' ? 'This phone cannot play this kind of video.' : 'The video is broken.';
    this.$['film']!.setShowing(false);
    this.$['problem']!.set('content', 'No video');
    this.$['problem']!.set('detail', why);
    this.$['problem']!.setShowing(true);
    return false; // the app may want to know, too
  },
  backTapped() {
    (this as Component & { doClosed(event: object): void }).doClosed({});
    return true;
  },
});

/** What is known of a file, one line for each. */
kind({
  name: 'Kit.Facts',
  kind: 'duyo.FittableRows',
  published: { facts: [] },
  components: [
    { kind: 'Kit.Back', content: 'Information' },
    { kind: 'rhea.Page', fit: true, components: [{ name: 'list', kind: 'rhea.List' }] },
  ],
  create() {
    this.inherited();
    this['factsChanged']();
  },
  factsChanged() {
    const list = this.$['list'];
    if (!list) return;
    list.destroyComponents();
    list.createComponents((this['facts'] as Array<[string, string]>).filter(([, value]) => value).map(([content, detail]) => ({ kind: 'rhea.Item', content, detail })) as never);
  },
});

/** Gives files to another app the user chooses. It is no mistake to choose none. */
export async function share(files: Blob[], names: string[]): Promise<void> {
  const types = new Set(files.map(({ type }) => type.split('/')[0]));
  const type = types.size === 1 ? `${[...types][0]}/*` : 'multipart/mixed';
  await activity('share', { type, number: files.length, blobs: files, filenames: names.map((name) => name.slice(name.lastIndexOf('/') + 1)), filepaths: names }).catch(() => {});
}

/** The same path if there is no such file yet, or `Lake-1.jpg`, `Lake-2.jpg` … */
export async function unusedName(kind: FileKind, path: string): Promise<string> {
  const dot = path.lastIndexOf('.') > path.lastIndexOf('/') ? path.lastIndexOf('.') : path.length;
  for (let count = 0; ; count++) {
    const name = count ? `${path.slice(0, dot)}-${count}${path.slice(dot)}` : path;
    if (await answer(storage(kind).get(name)).then(() => false, () => true)) return name;
  }
}

/** Puts a file there under this name or a similar one, which it returns. */
export async function save(kind: FileKind, path: string, file: Blob): Promise<string> {
  if ((await answer(storage(kind).freeSpace()).catch(() => Infinity)) < file.size + 1024 * 1024) throw new Error('There is no room left on the phone.');
  const name = await unusedName(kind, path);
  await answer(storage(kind).addNamed(file, name));
  return name;
}
