import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Redis } from 'ioredis';

const ACQUIRE = `
if redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX', ARGV[2]) then return redis.call('INCR', KEYS[2]) end
return 0`;
// "Only if it is still mine": the lock may have expired and belong to someone else.
const RENEW = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('PEXPIRE', KEYS[1], ARGV[2]) end return 0`;
const RELEASE = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;

export class LockBusyError extends Error {}
export interface HeldLock {
  /** Grows with each owner. The database can refuse writes with an older number. */
  fence: number;
  /** Aborted if the lock was lost while working. */
  signal: AbortSignal;
}
export interface LockOptions { ttlMs: number; waitMs?: number }

/**
 * Runs `work` in one process at a time, in normal conditions. A Redis lock can
 * be lost (long pause, failover), so it saves work, but it does not guarantee
 * correctness. Where correctness matters, also check `fence` in the database.
 */
export async function withLock<T>(redis: Redis, name: string, { ttlMs, waitMs = 0 }: LockOptions, work: (lock: HeldLock) => Promise<T>): Promise<T> {
  const key = `lock:{${name}}`;
  const token = randomUUID();
  const giveUpAt = Date.now() + waitMs;
  let fence: number;
  while ((fence = await redis.eval(ACQUIRE, 2, key, `${key}:fence`, token, ttlMs) as number) === 0) {
    if (Date.now() >= giveUpAt) throw new LockBusyError(`Lock "${name}" is held by someone else`);
    await sleep(20 + Math.random() * 30); // random, so that waiters do not ask in step
  }

  const lost = new AbortController();
  let goodUntil = Date.now() + ttlMs;
  const timer = setInterval(async () => {
    const askedAt = Date.now();
    const answer = await redis.eval(RENEW, 1, key, token, ttlMs).catch(() => 'unknown');
    if (answer === 1) goodUntil = askedAt + ttlMs;
    else if (answer === 0 || Date.now() >= goodUntil) lost.abort(new Error(`Lock "${name}" was lost`));
  }, ttlMs / 3);
  try {
    return await work({ fence, signal: lost.signal });
  } finally {
    clearInterval(timer);
    await redis.eval(RELEASE, 1, key, token).catch(() => {}); // otherwise it expires by itself
  }
}
