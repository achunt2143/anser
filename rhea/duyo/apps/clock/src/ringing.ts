import { playSound, stayAwake } from '#kit';

import type { Due } from './model.js';

/**
 * The window that rings is a page of its own (onring.html), which the system shows over everything, the lock screen too.
 * The app opens it; the two talk over a channel.
 */

export type Word = { ring: Due } | 'ready' | 'closed' | 'changed';

export const channel = (heard: (word: Word) => void) => {
  const line = new BroadcastChannel('clock');
  line.onmessage = (event: MessageEvent) => heard(event.data as Word);
  return { say: (word: Word) => line.postMessage(word), close: () => line.close() };
};

export const soundFile = (sound: string) => `/shared/resources/media/alarms/${sound}`;

/** After this it goes quiet and lets the screen go dark. */
const LONGEST = 10 * 60_000;

/** Sounds and shakes until the function it returns is called. */
export function ring({ sound, vibrate }: Due): () => void {
  const release = stayAwake('screen', LONGEST);
  const silence = sound ? playSound(soundFile(sound), 'alarm', true) : () => {};
  const shake = () => void navigator.vibrate?.([1000]);
  if (vibrate) shake();
  const shaking = vibrate ? setInterval(shake, 2000) : undefined;
  const stop = () => {
    clearInterval(shaking);
    clearTimeout(tired);
    navigator.vibrate?.(0);
    silence();
    release();
  };
  const tired = setTimeout(stop, LONGEST);
  return stop;
}
