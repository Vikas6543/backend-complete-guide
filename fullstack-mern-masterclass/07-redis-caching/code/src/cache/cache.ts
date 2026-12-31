import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Redis } from 'ioredis';

// Redis runs a script without any other command in between.
const READ = `
local value = redis.call('GET', KEYS[1])
if value then return {'hit', value} end
if redis.call('SET', KEYS[2], ARGV[1], 'NX', 'PX', ARGV[2]) then return {'load'} end
return {'wait'}`;
const FILL = `
if redis.call('GET', KEYS[2]) ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
redis.call('DEL', KEYS[2])
return 1`;
const GIVE_UP = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;

export interface CacheOptions {
  /** Include a version, such as "products:v2". Change it when the stored shape changes. */
  prefix: string;
  ttlMs: number;
  /** How long to remember that something does not exist. */
  missingTtlMs: number;
  /** One loader may work this long before another may try. */
  leaseMs?: number;
  /** How long others wait for that loader before asking the database themselves. */
  waitMs?: number;
  onError: (error: unknown) => void;
}

/**
 * Cache-aside with a lease. On a miss, one caller gets a lease (a random
 * token) and loads the value. This solves two problems at once:
 *  - Stampede: the others wait instead of all asking the database.
 *  - Stale fill: invalidate() deletes the lease too, so a value that was read
 *    BEFORE an update cannot be stored AFTER it.
 * If Redis is down, everything still works, only slower.
 */
export class Cache {
  readonly #redis: Redis;
  readonly #o: Required<CacheOptions>;
  readonly #inFlight = new Map<string, Promise<unknown>>();
  readonly stats = { hits: 0, loads: 0, shared: 0, errors: 0 };

  constructor(redis: Redis, options: CacheOptions) {
    this.#redis = redis;
    this.#o = { leaseMs: 5_000, waitMs: 1_000, ...options };
  }

  /** The result may be shared between callers: do not change it. */
  getOrLoad<T>(key: string, load: () => Promise<T | null>): Promise<T | null> {
    const running = this.#inFlight.get(key) as Promise<T | null> | undefined;
    if (running) { this.stats.shared++; return running; }
    const work = this.#read(key, load).finally(() => { if (this.#inFlight.get(key) === work) this.#inFlight.delete(key); });
    this.#inFlight.set(key, work);
    return work;
  }

  /** Call this AFTER the database change is committed. False: old data may stay until the TTL ends. */
  async invalidate(key: string): Promise<boolean> {
    this.#inFlight.delete(key); // later callers must not join a load that began before the change
    return (await this.#safely(() => this.#redis.del(...this.#keys(key)))) !== undefined;
  }

  // The braces keep both keys on the same node of a Redis Cluster.
  #keys(key: string): [value: string, lease: string] {
    const value = `${this.#o.prefix}:{${key}}`;
    return [value, `${value}:lease`];
  }
  async #read<T>(key: string, load: () => Promise<T | null>): Promise<T | null> {
    const keys = this.#keys(key);
    const token = randomUUID();
    const giveUpAt = Date.now() + this.#o.waitMs;
    for (;;) {
      const answer = await this.#safely(() => this.#redis.eval(READ, 2, ...keys, token, this.#o.leaseMs)) as [string, string?] | undefined;
      if (answer?.[0] === 'hit') { this.stats.hits++; return JSON.parse(answer[1]!) as T | null; }
      if (answer?.[0] === 'load') return this.#loadAndFill(keys, token, load);
      if (!answer || Date.now() >= giveUpAt) { this.stats.loads++; return load(); } // without storing
      await sleep(20);
    }
  }
  async #loadAndFill<T>(keys: [string, string], token: string, load: () => Promise<T | null>): Promise<T | null> {
    this.stats.loads++;
    let value: T | null;
    try {
      value = await load();
    } catch (error) {
      await this.#safely(() => this.#redis.eval(GIVE_UP, 1, keys[1], token)); // let the next caller try
      throw error;
    }
    // Different lifetimes, so that keys filled together do not expire together.
    const ttl = Math.round((value === null ? this.#o.missingTtlMs : this.#o.ttlMs) * (0.9 + Math.random() * 0.2));
    await this.#safely(() => this.#redis.eval(FILL, 2, ...keys, token, JSON.stringify(value), ttl));
    return value;
  }
  async #safely<R>(command: () => Promise<R>): Promise<R | undefined> {
    try { return await command(); } catch (error) { this.stats.errors++; this.#o.onError(error); return undefined; }
  }
}
