import type { Redis } from 'ioredis';
import type { Cache } from './cache.ts';

export interface TwoLevelOptions { channel: string; localTtlMs: number; maxEntries: number; onError: (error: unknown) => void }

/**
 * A small cache in this process in front of the shared one. Changes are
 * announced through Pub/Sub, so that all processes forget the key. Messages
 * can be lost, so the local lifetime must be short.
 */
export class TwoLevelCache {
  readonly #shared: Cache;
  readonly #publisher: Redis;
  readonly #o: TwoLevelOptions;
  readonly #local = new Map<string, { value: unknown; until: number }>();
  #changes = 0;

  /** `subscriber` needs its own connection: a subscribed connection cannot run normal commands. */
  private constructor(shared: Cache, publisher: Redis, options: TwoLevelOptions) { this.#shared = shared; this.#publisher = publisher; this.#o = options; }

  static async create(shared: Cache, publisher: Redis, subscriber: Redis, options: TwoLevelOptions): Promise<TwoLevelCache> {
    const cache = new TwoLevelCache(shared, publisher, options);
    subscriber.on('message', (channel, key) => { if (channel === options.channel) cache.#forget(key); });
    subscriber.on('close', () => cache.#forgetAll()); // messages may be missed from now on
    subscriber.on('ready', () => cache.#forgetAll());
    await subscriber.subscribe(options.channel);
    return cache;
  }

  async getOrLoad<T>(key: string, load: () => Promise<T | null>): Promise<T | null> {
    const entry = this.#local.get(key);
    if (entry && entry.until > Date.now()) return entry.value as T | null;
    const before = this.#changes;
    const value = await this.#shared.getOrLoad(key, load);
    if (before === this.#changes) { // nothing was invalidated while we waited
      if (this.#local.size >= this.#o.maxEntries) this.#local.delete(this.#local.keys().next().value!); // drop the oldest
      this.#local.set(key, { value, until: Date.now() + this.#o.localTtlMs });
    }
    return value;
  }
  async invalidate(key: string): Promise<void> {
    this.#forget(key);
    await this.#shared.invalidate(key);
    this.#forget(key); // someone may have read the old shared value in between
    try { await this.#publisher.publish(this.#o.channel, key); } catch (error) { this.#o.onError(error); }
  }
  #forget(key: string): void { this.#changes++; this.#local.delete(key); }
  #forgetAll(): void { this.#changes++; this.#local.clear(); }
}
