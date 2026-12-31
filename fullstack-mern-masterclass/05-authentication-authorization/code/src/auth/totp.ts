import { createHmac, randomBytes } from 'node:crypto';
import { safeEqual } from './crypto.ts';

// RFC 6238: a code is an HMAC of the current 30-second step, using a shared secret.
const STEP_MS = 30_000;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(data: Buffer): string {
  let bits = '';
  for (const byte of data) bits += byte.toString(2).padStart(8, '0');
  return (bits.match(/.{1,5}/g) ?? []).map((group) => ALPHABET[parseInt(group.padEnd(5, '0'), 2)]).join('');
}
export function base32Decode(text: string): Buffer {
  const bits = [...text].map((c) => {
    const value = ALPHABET.indexOf(c);
    if (value < 0) throw new Error('Invalid base32');
    return value.toString(2).padStart(5, '0');
  }).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}
export const newTotpSecret = (): string => base32Encode(randomBytes(20));

export function totpCode(secret: string, atMs: number, digits = 6): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(atMs / STEP_MS)));
  const mac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = (mac[mac.length - 1] as number) & 0x0f;
  return ((mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).toString().padStart(digits, '0');
}

/** Returns the matching step so the caller can refuse to accept it again. */
export function matchTotp(secret: string, code: string, nowMs = Date.now()): number | null {
  for (const drift of [0, -1, 1]) { // tolerate a clock that is one step off
    const at = nowMs + drift * STEP_MS;
    if (safeEqual(totpCode(secret, at), code)) return Math.floor(at / STEP_MS);
  }
  return null;
}
export const totpUri = (secret: string, email: string, issuer = 'Shop'): string =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${email}`)}?${new URLSearchParams({ secret, issuer })}`;
