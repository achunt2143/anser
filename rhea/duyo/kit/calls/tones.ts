import { settings } from '../phone.js';

import { telephony } from './calling.js';

/** The sounds of the keys: two tones each, as every phone has them. */
const LOW: Record<string, number> = { 1: 697, 2: 697, 3: 697, 4: 770, 5: 770, 6: 770, 7: 852, 8: 852, 9: 852, '*': 941, 0: 941, '#': 941 };
const HIGH: Record<string, number> = { 1: 1209, 4: 1209, 7: 1209, '*': 1209, 2: 1336, 5: 1336, 8: 1336, 0: 1336, 3: 1477, 6: 1477, 9: 1477, '#': 1477 };

const VOLUME = 0.3;
let context: AudioContext | null = null;

/** Two tones together for `ms`, or until the function it returns is called. */
function sound(frequencies: number[], ms?: number, after = 0): () => void {
  if (typeof AudioContext === 'undefined') return () => {};
  context ??= new AudioContext();
  void context.resume();
  const gain = context.createGain();
  const from = context.currentTime + after / 1000;
  // Without a slope at both ends it clicks.
  gain.gain.setValueAtTime(0, from);
  gain.gain.linearRampToValueAtTime(VOLUME, from + 0.02);
  gain.connect(context.destination);
  const tones = frequencies.map((frequency) => {
    const tone = context!.createOscillator();
    tone.frequency.value = frequency;
    tone.connect(gain);
    tone.start(from);
    return tone;
  });
  const end = (at: number) => {
    gain.gain.setTargetAtTime(0, at, 0.015);
    for (const tone of tones) tone.stop(at + 0.1);
  };
  if (ms !== undefined) end(from + ms / 1000);
  return () => ms === undefined && end(context!.currentTime);
}

let keySound = false;
let keyShake = false;
let shortTones = false;
/** Follows what the user wants of the keys. Returns how to stop. */
export function followKeySettings(): () => void {
  const stops = [
    settings.watch('phone.ring.keypad', true, (value) => (keySound = value)),
    settings.watch('keyboard.vibration', false, (value) => (keyShake = value)),
    settings.watch<string>('phone.dtmf.type', 'long', (value) => (shortTones = value === 'short')),
  ];
  return () => stops.forEach((stop) => stop());
}

/** A key goes down: its sound here, and during a call its tone for the other side. Returns what ends it. */
export function keyDown(key: string, onCall: boolean): () => void {
  if (keyShake) navigator.vibrate?.(50);
  const stop = keySound ? sound([LOW[key]!, HIGH[key]!], onCall && !shortTones ? undefined : 150) : () => {};
  const line = telephony() as unknown as { startTone(key: string, serviceId: number): void; stopTone(serviceId: number): void } | null;
  if (!onCall || !line) return stop;
  line.stopTone(0);
  line.startTone(key, 0);
  const timer = shortTones ? setTimeout(() => line.stopTone(0), 120) : undefined;
  return () => {
    clearTimeout(timer);
    line.stopTone(0);
    stop();
  };
}

/** Three times the tone of a busy line. It takes three seconds. */
export const busyTone = (): void => [0, 1000, 2000].forEach((after) => void sound([480, 620], 500, after));

/** Somebody else calls during a call: a short tone every ten seconds until the function it returns is called. */
export function waitingTone(): () => void {
  const play = () => void sound([440], 300);
  play();
  const timer = setInterval(play, 10_000);
  return () => clearInterval(timer);
}
