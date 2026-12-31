import { createHash } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { MongoServerError, type Collection, type Db } from 'mongodb';

export interface Result { status: number; body: unknown }
interface Entry { _id: string; fingerprint: string; owner: string; lockedUntil: Date; result: Result | null; createdAt: Date }

/**
 * Makes a POST safe to repeat. The client sends the same Idempotency-Key for
 * every attempt of the same action and always gets the first result.
 */
export class IdempotencyStore {
  readonly #entries: Collection<Entry>;
  readonly #lockMs: number;
  constructor(db: Db, { lockMs = 60_000 } = {}) { this.#entries = db.collection<Entry>('idempotency'); this.#lockMs = lockMs; }
  async createIndexes(): Promise<void> { await this.#entries.createIndex({ createdAt: 1 }, { expireAfterSeconds: 24 * 3600 }); }

  /**
   * `work` can run a second time if a server died in the middle, so it must
   * itself be protected, for example by a unique index.
   */
  async run(id: string, fingerprint: string, work: () => Promise<Result>): Promise<Result & { replayed: boolean }> {
    const owner = crypto.randomUUID();
    const lockedUntil = new Date(Date.now() + this.#lockMs);
    try {
      await this.#entries.insertOne({ _id: id, fingerprint, owner, lockedUntil, result: null, createdAt: new Date() });
    } catch (error) {
      if (!(error instanceof MongoServerError && error.code === 11000)) throw error;
      const existing = await this.#entries.findOne({ _id: id });
      if (existing && existing.fingerprint !== fingerprint) return { status: 422, body: { error: { code: 'KEY_USED_FOR_ANOTHER_REQUEST' } }, replayed: false };
      if (existing?.result) return { ...existing.result, replayed: true };
      // Still running, or its server died. Take it over only when the lock is old.
      const taken = await this.#entries.updateOne({ _id: id, result: null, lockedUntil: { $lte: new Date() } }, { $set: { owner, lockedUntil } });
      if (taken.modifiedCount === 0) return { status: 409, body: { error: { code: 'STILL_RUNNING' } }, replayed: false };
    }
    try {
      const result = await work();
      await this.#entries.updateOne({ _id: id, owner }, { $set: { result } });
      return { ...result, replayed: false };
    } catch (error) {
      await this.#entries.deleteOne({ _id: id, owner }); // it failed, so the client may try again
      throw error;
    }
  }
}

export function idempotent(store: IdempotencyStore, userId: (req: Request) => string, work: (req: Request) => Promise<Result>): RequestHandler {
  return async (req, res) => {
    const key = req.get('idempotency-key') ?? '';
    if (!/^[\w-]{10,100}$/.test(key)) { res.status(400).json({ error: { code: 'IDEMPOTENCY_KEY_REQUIRED' } }); return; }
    const user = userId(req);
    const fingerprint = createHash('sha256').update(JSON.stringify([req.method, req.originalUrl, req.body])).digest('hex');
    // The user is part of the ID. Otherwise a stranger's key could return your answer.
    const { status, body, replayed } = await store.run(`${user}:${key}`, fingerprint, () => work(req));
    if (replayed) res.set('idempotency-replayed', 'true');
    if (status === 409) res.set('retry-after', '1');
    res.status(status).json(body);
  };
}
