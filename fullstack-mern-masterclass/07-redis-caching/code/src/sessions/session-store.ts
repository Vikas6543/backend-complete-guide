import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';

export interface Session { userId: string; device: string; createdAt: number }
interface StoredSession extends Session { family: string }
export interface SessionOptions { prefix: string; idleMs: number; maxMs: number }

/**
 * Login sessions. Two limits: a session ends after `idleMs` without use, and
 * after `maxMs` in any case.
 *
 * Each user has a "family" value, and a session is valid only while it matches.
 * Deleting that one key ends all sessions at once. If Redis loses the key,
 * people must log in again. That is annoying, but safe.
 */
export class SessionStore {
  readonly #redis: Redis;
  readonly #o: SessionOptions;
  constructor(redis: Redis, options: SessionOptions) { this.#redis = redis; this.#o = options; }

  /** Returns the secret for the cookie. Redis only gets its hash. */
  async create(userId: string, device: string): Promise<string> {
    const id = randomBytes(32).toString('base64url');
    const familyKey = this.#familyKey(userId);
    const results = await this.#redis.multi().set(familyKey, randomUUID(), 'PX', this.#o.maxMs, 'NX').pexpire(familyKey, this.#o.maxMs).get(familyKey).exec();
    const family = results?.[2]?.[1] as string;
    const session: StoredSession = { userId, device, createdAt: Date.now(), family };
    await this.#redis.set(this.#sessionKey(id), JSON.stringify(session), 'PX', Math.min(this.#o.idleMs, this.#o.maxMs));
    return id;
  }
  async get(id: string): Promise<Session | null> {
    const key = this.#sessionKey(id);
    const text = await this.#redis.get(key);
    if (text === null) return null;
    const { family, ...session } = JSON.parse(text) as StoredSession;
    const remaining = session.createdAt + this.#o.maxMs - Date.now();
    if (remaining <= 0 || await this.#redis.get(this.#familyKey(session.userId)) !== family) return null;
    await this.#redis.pexpire(key, Math.min(this.#o.idleMs, remaining)); // does nothing if it was deleted meanwhile
    return session;
  }
  async destroy(id: string): Promise<void> { await this.#redis.del(this.#sessionKey(id)); }
  async destroyAll(userId: string): Promise<void> { await this.#redis.del(this.#familyKey(userId)); }

  #sessionKey(id: string): string { return `${this.#o.prefix}:session:${createHash('sha256').update(id).digest('hex')}`; }
  #familyKey(userId: string): string { return `${this.#o.prefix}:family:${userId}`; }
}
