import { settings } from '#kit';

/** The lock screen reads the code as it was kept by Firefox OS: salted, and stretched with PBKDF2. */
const DIGEST = 'lockscreen.passcode-lock.digest.';
export const CODE = 'lockscreen.passcode-lock.enabled';
export const LOCK = 'lockscreen.enabled';

const bytes = (kept: unknown): Uint8Array => new Uint8Array(Object.values(kept as Record<string, number>));

async function digest(code: string, salt: Uint8Array, iterations: number, hash: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash, salt: salt as BufferSource, iterations }, key, 160));
}

export async function setCode(code: string): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(8));
  const value = await digest(code, salt, 1000, 'SHA-1');
  await settings.set({ [`${DIGEST}salt`]: salt, [`${DIGEST}value`]: value, [`${DIGEST}iterations`]: 1000, [`${DIGEST}algorithm`]: 'SHA-1' });
  await settings.set({ [CODE]: true });
}

export async function isCode(code: string): Promise<boolean> {
  const [salt, value, iterations, algorithm] = await Promise.all(['salt', 'value', 'iterations', 'algorithm'].map((part) => settings.get<unknown>(DIGEST + part, null)));
  if (!salt || !value) return false;
  const mine = await digest(code, bytes(salt), Number(iterations), String(algorithm));
  const kept = bytes(value);
  return kept.length === mine.length && kept.every((byte, at) => byte === mine[at]);
}
