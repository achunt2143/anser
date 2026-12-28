import { settings } from '#kit/phone.js';

/** The pattern of the standard: how many halves of a second it is on, off, on... */
const PATTERN = [4, 1, 2, 1, 2, 1, 4, 1, 2, 1, 2, 1];
const LOUDNESS = 0.3;

/** The two tones that say "emergency" everywhere, as loud as notifications are, for eleven seconds. */
function sound(): void {
  const context = new (AudioContext as unknown as new (channel?: string) => AudioContext)(...('mozSettings' in navigator && !('chrome' in window) ? ['notification'] : []));
  const gain = context.createGain();
  const curve = PATTERN.flatMap((halves, index) => Array<number>(halves).fill(index % 2 ? 0 : LOUDNESS));
  gain.gain.setValueCurveAtTime(new Float32Array(curve), context.currentTime, 11);
  gain.connect(context.destination);
  for (const frequency of [853, 960]) {
    const tone = context.createOscillator();
    tone.frequency.value = frequency;
    tone.connect(gain);
    tone.start();
    tone.stop(context.currentTime + 11);
  }
}

export async function signal(): Promise<void> {
  if (await settings.get('audio.volume.notification', 15)) sound();
  if (!(await settings.get('vibration.enabled', true))) return;
  const shake = () => navigator.vibrate?.(PATTERN.map((halves) => halves * 500));
  // A page that is not shown yet may not.
  if (document.hidden) document.addEventListener('visibilitychange', shake, { once: true });
  else shake();
}
