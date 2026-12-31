import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { Collection } from 'mongodb';

const PUT_IF_NEWER = `
local current = redis.call('HGET', KEYS[1], 'version')
if current and tonumber(current) >= tonumber(ARGV[1]) then return 0 end
redis.call('HSET', KEYS[1], 'version', ARGV[1], 'value', ARGV[2])
redis.call('PEXPIRE', KEYS[1], ARGV[3])
return 1`;

export interface Versioned { version: number }

/**
 * Write-through: each save goes to the database AND the cache, so the next
 * read is a hit. Two saves can reach Redis in the wrong order. The version
 * makes sure that the newest one stays.
 */
export class WriteThrough<T extends Versioned> {
  readonly #redis: Redis; readonly #prefix: string; readonly #ttlMs: number; readonly #save: (id: string, change: Partial<T>) => Promise<T>;
  constructor(redis: Redis, options: { prefix: string; ttlMs: number; save: (id: string, change: Partial<T>) => Promise<T> }) {
    this.#redis = redis; this.#prefix = options.prefix; this.#ttlMs = options.ttlMs; this.#save = options.save;
  }
  async update(id: string, change: Partial<T>): Promise<T> {
    const saved = await this.#save(id, change); // the database first: it is the truth
    await this.put(id, saved);
    return saved;
  }
  /** Returns false if the cache already holds this version or a newer one. */
  async put(id: string, value: T): Promise<boolean> {
    return (await this.#redis.eval(PUT_IF_NEWER, 1, `${this.#prefix}:${id}`, value.version, JSON.stringify(value), this.#ttlMs)) === 1;
  }
  async get(id: string): Promise<T | null> {
    const text = await this.#redis.hget(`${this.#prefix}:${id}`, 'value');
    return text === null ? null : JSON.parse(text) as T;
  }
}

const CUT_BATCH = `
if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
redis.call('RENAME', KEYS[1], KEYS[2])
redis.call('SADD', KEYS[3], ARGV[1])
return 1`;

export type SaveCounts = (batchId: string, counts: ReadonlyMap<string, number>) => Promise<void>;

/**
 * Write-behind: count in Redis now, save to the database later in batches.
 * Fast, but the newest counts are lost if Redis loses its memory. Use it for
 * page views, never for money or stock.
 */
export class ViewCounter {
  readonly #redis: Redis;
  readonly #prefix: string;
  constructor(redis: Redis, prefix: string) { this.#redis = redis; this.#prefix = `{${prefix}}`; }

  async add(productId: string): Promise<void> { await this.#redis.hincrby(`${this.#prefix}:pending`, productId, 1); }

  /**
   * Safe to repeat and to run twice at once. A batch is removed only after it
   * was saved, so `save` can see the same batchId again and must ignore it.
   */
  async flush(save: SaveCounts): Promise<number> {
    const id = randomUUID();
    await this.#redis.eval(CUT_BATCH, 3, `${this.#prefix}:pending`, `${this.#prefix}:batch:${id}`, `${this.#prefix}:batches`, id);
    let saved = 0;
    for (const batchId of await this.#redis.smembers(`${this.#prefix}:batches`)) { // also what a crashed flush left behind
      const key = `${this.#prefix}:batch:${batchId}`;
      const counts = new Map(Object.entries(await this.#redis.hgetall(key)).map(([product, n]) => [product, Number(n)]));
      if (counts.size > 0) { await save(batchId, counts); saved++; }
      await this.#redis.multi().del(key).srem(`${this.#prefix}:batches`, batchId).exec();
    }
    return saved;
  }
}

export interface ProductViews { _id: string; views: number; batches: string[] }
/** Each document remembers its latest batches, so a repeated batch adds nothing. */
export const saveViewsToMongo = (products: Collection<ProductViews>): SaveCounts => async (batchId, counts) => {
  await products.bulkWrite([...counts].map(([_id, views]) => ({
    updateOne: { filter: { _id, batches: { $ne: batchId } }, update: { $inc: { views }, $push: { batches: { $each: [batchId], $slice: -20 } } } },
  })), { ordered: false });
};
