import type { Redis } from 'ioredis';

// KEYS[1]: this user's connections with the time until which each one counts.
// KEYS[2]: all users who are shown as online, with their latest such time.
const SET = `
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
redis.call('ZADD', KEYS[1], now + ARGV[3], ARGV[2])
local latest = redis.call('ZREVRANGE', KEYS[1], 0, 0, 'WITHSCORES')[2]
redis.call('PEXPIREAT', KEYS[1], latest)
return redis.call('ZADD', KEYS[2], latest, ARGV[1])`; // 1 if the user was not in the list
const SWEEP = `
local t = redis.call('TIME')
local gone = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', t[1] * 1000 + math.floor(t[2] / 1000), 'LIMIT', 0, 100)
if #gone > 0 then redis.call('ZREM', KEYS[1], unpack(gone)) end
return gone`;

export interface PresenceOptions { prefix: string; aliveMs?: number; graceMs?: number }

/**
 * Who is online, across all servers and devices.
 * - Every connection must be renewed. If a server crashes, its users disappear by themselves.
 * - After a disconnect, the user counts as online for a short grace period,
 *   so that reloading a page does not flicker.
 */
export class Presence {
  readonly #redis: Redis;
  readonly #aliveMs: number;
  readonly #graceMs: number;
  readonly #prefix: string;
  constructor(redis: Redis, { prefix, aliveMs = 60_000, graceMs = 5_000 }: PresenceOptions) {
    this.#redis = redis; this.#aliveMs = aliveMs; this.#graceMs = graceMs; this.#prefix = `{${prefix}}`;
  }
  /** On connect, and again regularly. Returns true if the user has just come online. */
  async alive(userId: string, connectionId: string): Promise<boolean> { return (await this.#set(userId, connectionId, this.#aliveMs)) === 1; }
  async disconnected(userId: string, connectionId: string): Promise<void> { await this.#set(userId, connectionId, this.#graceMs); }
  /** Returns users who went offline. Each one is returned once, to one server only. */
  async sweep(): Promise<string[]> { return await this.#redis.eval(SWEEP, 1, `${this.#prefix}:online`) as string[]; }
  async whoIsOnline(userIds: readonly string[]): Promise<string[]> {
    if (userIds.length === 0) return [];
    const scores = await this.#redis.zmscore(`${this.#prefix}:online`, ...userIds);
    return userIds.filter((_, i) => scores[i] !== null);
  }
  #set(userId: string, connectionId: string, ms: number): Promise<unknown> {
    return this.#redis.eval(SET, 2, `${this.#prefix}:user:${userId}`, `${this.#prefix}:online`, userId, connectionId, ms);
  }
}
