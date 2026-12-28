import { onShown } from '#kit';

/** Plays one tone at a time, as loud as the phone rings. Tells which one, and when it is over. */
export function player(changed: (playing: string | null) => void) {
  const audio = new Audio();
  (audio as unknown as { mozAudioChannelType: string }).mozAudioChannelType = 'ringer';
  let url = '';
  let playing: string | null = null;
  const now = (id: string | null) => {
    playing = id;
    changed(id);
  };
  const stop = () => {
    audio.pause();
    if (playing !== null) now(null);
  };
  audio.addEventListener('ended', () => now(null));
  const forget = onShown((shown) => !shown && stop());
  return {
    /** Plays it from its beginning. Whether it can be played is known when the promise is settled. */
    async play(id: string, sound: string | Blob | null): Promise<boolean> {
      stop();
      if (url) URL.revokeObjectURL(url);
      url = sound instanceof Blob ? URL.createObjectURL(sound) : '';
      if (!sound) return true;
      audio.src = url || (sound as string);
      now(id);
      try {
        await audio.play();
        return true;
      } catch (error) {
        // Another one was chosen before it began: that says nothing about this one.
        if ((error as DOMException).name === 'AbortError') return true;
        if (playing === id) now(null);
        return false;
      }
    },
    stop,
    get playing() {
      return playing;
    },
    destroy() {
      stop();
      forget();
      if (url) URL.revokeObjectURL(url);
    },
  };
}
