import { createHmac, timingSafeEqual } from 'node:crypto';

export interface AuditEvent { at: string; who: string; action: string; target: string; result: 'ok' | 'denied'; ip?: string }
export interface AuditEntry { number: number; event: AuditEvent; seal: string }

/**
 * An audit log in which later changes are noticed. Each seal includes the seal
 * before it, like the links of a chain. Keep the key, and regularly the newest
 * seal, outside of this system. Otherwise an attacker can rebuild the chain, or
 * cut off its end unnoticed.
 */
export class AuditLog {
  readonly #key: Buffer;
  readonly entries: AuditEntry[] = []; // in production: a collection to which the app may only add
  constructor(key: Buffer) { this.#key = key; }

  add(event: AuditEvent): AuditEntry {
    const number = this.entries.length + 1;
    const entry = { number, event, seal: this.#seal(number, event, this.entries.at(-1)?.seal ?? '') };
    this.entries.push(entry);
    return entry;
  }
  /** Returns the number of the first entry that does not fit, or null if all is well. */
  firstProblem(entries: readonly AuditEntry[], expectedLast?: AuditEntry): number | null {
    let before = '';
    for (const [i, { number, event, seal }] of entries.entries()) {
      const expected = Buffer.from(this.#seal(i + 1, event, before));
      const found = Buffer.from(seal);
      if (number !== i + 1 || found.length !== expected.length || !timingSafeEqual(found, expected)) return i + 1;
      before = seal;
    }
    if (expectedLast && entries[expectedLast.number - 1]?.seal !== expectedLast.seal) return expectedLast.number; // the end is missing
    return null;
  }
  #seal(number: number, e: AuditEvent, before: string): string {
    // A fixed order of fields: the order in an object could change when stored.
    return createHmac('sha256', this.#key).update(JSON.stringify([before, number, e.at, e.who, e.action, e.target, e.result, e.ip ?? null])).digest('base64url');
  }
}
