import 'fake-indexeddb/auto';

import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom has no layout and plays no sound. These stand in for what the kinds and the apps call; they do not model it.
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;
// jsdom's files can only be read with a FileReader.
const read = (blob: Blob, how: 'readAsArrayBuffer' | 'readAsText') =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader[how](blob);
  });
Blob.prototype.arrayBuffer ??= function (this: Blob) {
  return read(this, 'readAsArrayBuffer') as Promise<ArrayBuffer>;
};
Blob.prototype.text ??= function (this: Blob) {
  return read(this, 'readAsText') as Promise<string>;
};
HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
  Object.defineProperty(this, 'paused', { value: false, configurable: true });
  playing.add(this);
  return Promise.resolve();
};
HTMLMediaElement.prototype.pause = function (this: HTMLMediaElement) {
  Object.defineProperty(this, 'paused', { value: true, configurable: true });
  playing.delete(this);
};

/** The sounds and videos that play now. */
export const playing = new Set<HTMLMediaElement>();

afterEach(() => {
  cleanup();
  playing.clear();
  localStorage.clear();
});
