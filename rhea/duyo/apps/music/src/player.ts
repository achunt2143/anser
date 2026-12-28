import { stayAwake } from '#kit';
import { kept } from '#kit/db.js';
import { remote, type Remote, type Wish } from '#kit/media/remote.js';

import { artistOf, UNKNOWN_ALBUM, type Source } from './songs.js';

export type Repeat = 'off' | 'all' | 'song';

/** Before this, a tap on "previous" goes to the song before; later it begins again. */
const AGAIN_AFTER = 3;
const STEP = 10;

const shuffled = (count: number, first: number): number[] => {
  const order = Array.from({ length: count }, (_, at) => at).filter((at) => at !== first);
  for (let at = order.length - 1; at > 0; at--) {
    const with_ = Math.floor(Math.random() * (at + 1));
    [order[at], order[with_]] = [order[with_]!, order[at]!];
  }
  return first < 0 ? order : [first, ...order];
};

/** Plays a list of songs, one after the other, in its order or in any. */
export class Player {
  /** The song that plays or waits, by its path. */
  song: string | null = null;
  playing = false;
  at = 0;
  length = 0;
  repeat: Repeat = 'off';
  shuffle = false;

  readonly #audio = new Audio();
  readonly #songs: Source;
  readonly #heard = new Set<() => void>();
  #tray: Remote | null = null;
  #names: string[] = [];
  /** Which of them plays when, and where in that it is now. */
  #order: number[] = [];
  #place = 0;
  #url = '';
  #failed = 0;
  #told = 0;
  #awake: (() => void) | null = null;
  #seeking: ReturnType<typeof setInterval> | undefined;
  /** Something to play when the headset asks before anything was chosen. */
  anything: () => string[] = () => [];
  onfailed: (name: string) => void = () => {};

  constructor(songs: Source) {
    this.#songs = songs;
    const audio = this.#audio;
    (audio as unknown as { mozAudioChannelType: string }).mozAudioChannelType = 'content';
    audio.addEventListener('play', () => this.#now(true));
    audio.addEventListener('pause', () => this.#now(false));
    const time = () => {
      this.at = audio.currentTime;
      this.length = Number.isFinite(audio.duration) ? audio.duration : 0;
      this.#tell();
    };
    for (const type of ['timeupdate', 'durationchange', 'seeked']) audio.addEventListener(type, time);
    audio.addEventListener('ended', () => {
      const info = this.song && this.#songs.get(this.song)?.info;
      if (info) this.#songs.update(this.song!, { played: (info.played ?? 0) + 1 });
      if (this.repeat === 'song') void this.#start(this.song!);
      else void this.#go(1, true);
    });
    audio.addEventListener('error', () => audio.getAttribute('src') && this.#skip());
  }

  /** Links it with the tray, the lock screen and the headset, and takes up what was chosen last time. */
  async connect(): Promise<this> {
    this.#tray = remote(`${location.origin}/rhea/skin/icons/music.svg`, (wish) => this.#wished(wish));
    this.repeat = await kept.get<Repeat>('music.repeat', 'off');
    this.shuffle = await kept.get('music.shuffle', false);
    this.#tell();
    return this;
  }

  watch(callback: () => void): () => void {
    this.#heard.add(callback);
    return () => void this.#heard.delete(callback);
  }
  #tell(): void {
    for (const callback of [...this.#heard]) callback();
    // The tray only draws a line that grows: once a second will do.
    if (!this.#tray || (this.playing && Date.now() - this.#told < 1000)) return;
    this.#told = Date.now();
    this.#tray.status(this.playing ? 'PLAYING' : this.song ? 'PAUSED' : 'STOPPED', this.at, this.length);
  }
  #now(playing: boolean): void {
    this.playing = playing;
    this.#awake?.();
    this.#awake = playing ? stayAwake('cpu') : null;
    this.#told = 0;
    this.#tell();
  }

  /** Plays these, from this one on. Without it, any of them first. */
  play(names: string[], first: string | null, shuffle = this.shuffle): Promise<void> {
    this.#names = names;
    if (shuffle !== this.shuffle) this.setShuffle(shuffle);
    const at = first ? names.indexOf(first) : shuffle ? Math.floor(Math.random() * names.length) : 0;
    this.#line(at);
    this.#failed = 0;
    return names[at] === undefined ? Promise.resolve() : this.#start(names[at]!);
  }
  #line(at: number): void {
    this.#order = this.shuffle ? shuffled(this.#names.length, at) : this.#names.map((_, one) => one);
    this.#place = this.shuffle ? 0 : Math.max(0, at);
  }

  async #start(name: string, play = true): Promise<void> {
    clearInterval(this.#seeking);
    const again = this.song === name && !!this.#url;
    this.song = name;
    this.at = 0;
    const info = this.#songs.get(name);
    if (!again) this.length = 0;
    this.#told = 0;
    this.#tell();
    if (info) this.#tray?.playing({ title: info.info.title, artist: artistOf(info), album: info.info.album ?? UNKNOWN_ALBUM, length: 0, picture: info.info.cover ?? null });
    const audio = this.#audio;
    if (again) audio.currentTime = 0;
    else {
      audio.pause();
      const file = await this.#songs.file(name).catch(() => null);
      if (this.song !== name) return; // another one was chosen meanwhile
      if (!file) return this.#skip();
      URL.revokeObjectURL(this.#url);
      this.#url = URL.createObjectURL(file);
      audio.src = this.#url;
    }
    if (!play) return;
    try {
      await audio.play();
      this.#failed = 0;
    } catch (error) {
      // What cannot be played is told by the element's own event.
      if ((error as DOMException).name === 'NotAllowedError') console.warn('It may not play by itself.');
    }
  }
  #skip(): void {
    const name = this.song!;
    this.onfailed(name);
    if (++this.#failed < this.#names.length) void this.#go(1, true);
    else this.#now(false);
  }

  #go(by: 1 | -1, alone = false): Promise<void> {
    let place = this.#place + by;
    if (place < 0) place = 0;
    const over = place >= this.#order.length;
    if (over) {
      // From the beginning again, in another order. Where nothing repeats, it waits there.
      if (this.shuffle) this.#order = shuffled(this.#names.length, -1);
      place = 0;
    }
    this.#place = place;
    const name = this.#names[this.#order[place] ?? 0];
    return name === undefined ? Promise.resolve() : this.#start(name, !over || this.repeat === 'all' || !alone);
  }
  next(): void {
    void this.#go(1);
  }
  previous(): void {
    if (this.#audio.currentTime > AGAIN_AFTER || this.#place === 0) this.seek(0);
    else void this.#go(-1);
  }
  toggle(): void {
    if (this.playing) this.pause();
    else if (this.song) void this.#audio.play().catch(() => {});
    else void this.play(this.anything(), null, true);
  }
  pause(): void {
    this.#audio.pause();
  }
  seek(at: number): void {
    this.#audio.currentTime = Math.max(0, Math.min(at, this.length || at));
    this.at = this.#audio.currentTime;
    this.#told = 0;
    this.#tell();
  }
  /** On and on until it is let go. */
  run(way: 1 | -1): () => void {
    clearInterval(this.#seeking);
    const timer = (this.#seeking = setInterval(() => this.seek(this.#audio.currentTime + way * STEP), 250));
    return () => clearInterval(timer);
  }

  setRepeat(repeat: Repeat): void {
    this.repeat = repeat;
    void kept.set('music.repeat', repeat);
    this.#tell();
  }
  setShuffle(shuffle: boolean): void {
    this.shuffle = shuffle;
    void kept.set('music.shuffle', shuffle);
    if (this.song) this.#line(this.#names.indexOf(this.song));
    this.#tell();
  }

  #wished(wish: Wish): void {
    if (wish === 'toggle' || (wish === 'play' && !this.playing)) this.toggle();
    else if (wish === 'pause') this.pause();
    else if (wish === 'next') this.next();
    else if (wish === 'previous') this.previous();
    else if (wish === 'forward' || wish === 'rewind') this.run(wish === 'forward' ? 1 : -1);
    else if (wish === 'release') clearInterval(this.#seeking);
    else if (wish === 'tell') {
      this.#told = 0;
      this.#tell();
    }
  }

  close(): void {
    clearInterval(this.#seeking);
    this.pause();
    this.#awake?.();
    this.#audio.removeAttribute('src');
    URL.revokeObjectURL(this.#url);
    this.#heard.clear();
  }
}
