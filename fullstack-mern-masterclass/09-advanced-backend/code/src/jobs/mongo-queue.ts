import { randomUUID } from 'node:crypto';
import type { ClientSession, Collection, Db } from 'mongodb';

interface Entry<T> { _id: string; data: T; state: 'waiting' | 'done' | 'dead'; nextAt: Date; owner: string | null; attempts: number; lastError: string | null; createdAt: Date }
export interface QueueOptions { maxAttempts?: number; leaseMs?: number; backoffMs?: number }

/**
 * A small durable queue in MongoDB. Its advantage over BullMQ (Module 7): an
 * entry can be added in the SAME transaction as the change that causes it.
 * So this is a transactional outbox (Module 6) and a queue in one.
 */
export class MongoQueue<T> {
  readonly #entries: Collection<Entry<T>>;
  readonly #o: Required<QueueOptions>;
  constructor(db: Db, name: string, options: QueueOptions = {}) {
    this.#entries = db.collection<Entry<T>>(`queue_${name}`);
    this.#o = { maxAttempts: 8, leaseMs: 60_000, backoffMs: 5_000, ...options };
  }
  async createIndexes(): Promise<void> { await this.#entries.createIndex({ state: 1, nextAt: 1 }); }

  /** Returns false if this ID was added before. */
  async add(id: string, data: T, session?: ClientSession): Promise<boolean> {
    const now = new Date();
    const entry = { data, state: 'waiting' as const, nextAt: now, owner: null, attempts: 0, lastError: null, createdAt: now };
    // An upsert, because a duplicate-key error would cancel the caller's transaction.
    const result = await this.#entries.updateOne({ _id: id } as object, { $setOnInsert: entry as object }, { upsert: true, ...(session && { session }) });
    return result.upsertedCount === 1;
  }
  /** Handles everything that is due. Several servers may do this at once. */
  async process(handle: (data: T, info: { id: string; attempt: number }) => Promise<void>): Promise<{ done: number; failed: number }> {
    const count = { done: 0, failed: 0 };
    for (;;) {
      const now = Date.now();
      const owner = randomUUID();
      const entry = await this.#entries.findOneAndUpdate(
        { state: 'waiting', nextAt: { $lte: new Date(now) } } as object,
        { $set: { nextAt: new Date(now + this.#o.leaseMs), owner }, $inc: { attempts: 1 } } as object, // if we die, it becomes due again
        { sort: { nextAt: 1 }, returnDocument: 'after' },
      );
      if (!entry) return count;
      const mine = { _id: entry._id, owner } as object;
      try {
        await handle(entry.data as T, { id: entry._id, attempt: entry.attempts });
        await this.#entries.updateOne(mine, { $set: { state: 'done' } } as object);
        count.done++;
      } catch (error) {
        const dead = entry.attempts >= this.#o.maxAttempts;
        const wait = Math.min(3600_000, this.#o.backoffMs * 2 ** (entry.attempts - 1)) * (0.5 + Math.random() / 2);
        await this.#entries.updateOne(mine, { $set: { state: dead ? 'dead' : 'waiting', nextAt: new Date(Date.now() + wait), lastError: (error as Error).message } } as object);
        count.failed++;
      }
    }
  }
  /** Connect the number of dead entries to an alert. */
  async counts(): Promise<{ waiting: number; dead: number }> {
    const [waiting, dead] = await Promise.all(['waiting', 'dead'].map((state) => this.#entries.countDocuments({ state } as object)));
    return { waiting: waiting!, dead: dead! };
  }
}
