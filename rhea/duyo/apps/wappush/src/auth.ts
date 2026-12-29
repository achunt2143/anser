/**
 * OMA Client Provisioning authentication (WAP-183).
 * Signs the raw WBXML payload with HMAC-SHA1 using the user's PIN.
 */

export interface AuthInfo {
  sec: string;
  checked?: boolean;
  pass?: boolean;
  mac?: string;
  data?: Uint8Array | number[];
}

export const AUTH_ERROR = 'There was an error while authenticating the sender of the message.';
export const UNSUPPORTED_AUTH = 'The authentication mechanism is not supported yet.';

const rol = (value: number, bits: number): number => ((value << bits) | (value >>> (32 - bits))) >>> 0;

/** SHA-1 (FIPS 180-4), used only for OMA CP HMAC-SHA1 message authentication codes. */
export function sha1(input: Uint8Array): Uint8Array {
  const bitLen = input.length * 8;
  const padLen = ((56 - ((input.length + 1) % 64)) + 64) % 64;
  const padded = new Uint8Array(input.length + 1 + padLen + 8);
  padded.set(input);
  padded[input.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x1_0000_0000), false);
  view.setUint32(padded.length - 4, bitLen >>> 0, false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 80; i++) w[i] = rol(w[i - 3]! ^ w[i - 8]! ^ w[i - 14]! ^ w[i - 16]!, 1);

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      const f =
        i < 20 ? (b & c) | (~b & d) :
        i < 40 ? b ^ c ^ d :
        i < 60 ? (b & c) | (b & d) | (c & d) :
        b ^ c ^ d;
      const k = i < 20 ? 0x5a827999 : i < 40 ? 0x6ed9eba1 : i < 60 ? 0x8f1bbcdc : 0xca62c1d6;
      const temp = (rol(a, 5) + f + e + k + w[i]!) >>> 0;
      e = d;
      d = c;
      c = rol(b, 30);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const out = new Uint8Array(20);
  const outView = new DataView(out.buffer);
  [h0, h1, h2, h3, h4].forEach((word, index) => outView.setUint32(index * 4, word, false));
  return out;
}

/** Uppercase hexadecimal HMAC-SHA1, matching OMA CP's MAC attribute. */
export function hmacSha1Hex(pin: string, raw: Uint8Array | number[]): string {
  const keyBytes = new TextEncoder().encode(pin);
  const key = keyBytes.length > 64 ? sha1(keyBytes) : keyBytes;
  const block = new Uint8Array(64);
  block.set(key);

  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    ipad[i] = block[i]! ^ 0x36;
    opad[i] = block[i]! ^ 0x5c;
  }

  const data = raw instanceof Uint8Array ? raw : Uint8Array.from(raw);
  const inner = new Uint8Array(64 + data.length);
  inner.set(ipad);
  inner.set(data, 64);
  const innerHash = sha1(inner);

  const outer = new Uint8Array(64 + 20);
  outer.set(opad);
  outer.set(innerHash, 64);
  return Array.from(sha1(outer), (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function isDocumentValid(userPin: string, auth: AuthInfo): boolean {
  switch (auth.sec) {
    case 'NETWPIN':
      throw new Error(AUTH_ERROR);
    case 'USERPIN':
      return (auth.mac ?? '').toUpperCase() === hmacSha1Hex(userPin, auth.data ?? []);
    case 'USERNETWPIN':
    case 'USERPINMAC':
    default:
      throw new Error(UNSUPPORTED_AUTH);
  }
}
