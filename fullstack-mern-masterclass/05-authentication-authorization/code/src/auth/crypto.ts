import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** A long random token. 256 bits cannot be guessed, so a plain hash protects it at rest. */
export const newToken = (): string => randomBytes(32).toString('base64url');
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('base64url');

export const newOtp = (): string => randomInt(0, 1_000_000).toString().padStart(6, '0');

export function safeEqual(a: string, b: string): boolean {
  const [x, y] = [a, b].map((s) => createHash('sha256').update(s).digest()) as [Buffer, Buffer];
  return timingSafeEqual(x, y);
}

/** Keys kept outside the database, so a copy of the database alone is not enough. */
export class DataProtector {
  readonly #encryptionKey: Buffer;
  readonly #hmacKey: Buffer;
  constructor(masterKey: Buffer) {
    const derive = (purpose: string) => Buffer.from(hkdfSync('sha256', masterKey, '', purpose, 32));
    this.#encryptionKey = derive('encryption');
    this.#hmacKey = derive('one-time-codes');
  }
  /** A 6-digit code has a million values, so a plain hash could be reversed at once. */
  hashCode(context: string, code: string): string {
    return createHmac('sha256', this.#hmacKey).update(`${context}:${code}`).digest('base64url');
  }
  /** AES-256-GCM. `context` ties the text to its owner, so it cannot be moved to another record. */
  encrypt(text: string, context: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.#encryptionKey, iv).setAAD(Buffer.from(context));
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
  }
  decrypt(value: string, context: string): string {
    const [iv, tag, data] = value.split('.').map((part) => Buffer.from(part, 'base64url'));
    if (!iv || !tag || !data || tag.length !== 16) throw new Error('Malformed encrypted value');
    const decipher = createDecipheriv('aes-256-gcm', this.#encryptionKey, iv, { authTagLength: 16 }).setAAD(Buffer.from(context)).setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  }
}
