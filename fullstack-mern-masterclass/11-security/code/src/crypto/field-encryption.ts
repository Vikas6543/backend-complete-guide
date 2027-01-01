import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

export interface KeyRing { current: string; keys: Readonly<Record<string, Buffer>>; indexKey: Buffer }

/**
 * Encrypts single fields, such as a tax number, with AES-256-GCM. A stolen
 * backup is then useless without the keys, which live somewhere else.
 *
 * `context` says where the value belongs, for example "user:42:pan". It is not
 * stored, but decrypting fails if it differs. So nobody can copy Asha's
 * encrypted value into Ravi's record.
 */
export class FieldEncryption {
  readonly #ring: KeyRing;
  constructor(ring: KeyRing) {
    for (const key of [ring.indexKey, ...Object.values(ring.keys)]) if (key.length !== 32) throw new Error('Keys must have 32 bytes');
    if (!ring.keys[ring.current]) throw new Error('The current key is missing');
    this.#ring = ring;
  }
  encrypt(text: string, context: string): string {
    const { current, keys } = this.#ring;
    const iv = randomBytes(12); // new for every value. Repeating it with the same key breaks GCM completely
    const cipher = createCipheriv('aes-256-gcm', keys[current]!, iv).setAAD(Buffer.from(context));
    const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return ['v1', current, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
  }
  /** Throws if the value was changed, or belongs somewhere else. */
  decrypt(stored: string, context: string): string {
    const [version, keyId, iv, tag, data] = stored.split('.');
    const key = Object.hasOwn(this.#ring.keys, keyId ?? '') ? this.#ring.keys[keyId!] : undefined;
    if (version !== 'v1' || !key || !iv || !tag || data === undefined) throw new Error('Unknown format or key');
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), { authTagLength: 16 }).setAAD(Buffer.from(context)).setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  }
  /** For key rotation: encrypt such values again in the background. */
  isOutdated(stored: string): boolean { return stored.split('.')[1] !== this.#ring.current; }

  /**
   * Equal values give equal results, so you can search for an exact match and
   * set a unique index without decrypting. It does reveal which values are equal.
   */
  searchIndex(text: string): string { return createHmac('sha256', this.#ring.indexKey).update(text.trim().toUpperCase()).digest('base64url'); }
}
