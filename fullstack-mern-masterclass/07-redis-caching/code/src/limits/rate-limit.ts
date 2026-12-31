import type { RequestHandler, Request } from 'express';
import type { Redis } from 'ioredis';

// Token bucket. Redis supplies the time, so servers with different clocks agree.
const TAKE = `
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
local size, perMs = tonumber(ARGV[1]), tonumber(ARGV[2])
local bucket = redis.call('HMGET', KEYS[1], 'tokens', 'at')
local tokens, at = tonumber(bucket[1]) or size, tonumber(bucket[2]) or now
tokens = math.min(size, tokens + math.max(0, now - at) * perMs)
local allowed = tokens >= 1 and 1 or 0
tokens = tokens - allowed
redis.call('HSET', KEYS[1], 'tokens', tokens, 'at', now)
redis.call('PEXPIRE', KEYS[1], math.ceil(size / perMs))
return {allowed, math.floor(tokens), allowed == 1 and 0 or math.ceil((1 - tokens) / perMs)}`;

export interface Limit { name: string; burst: number; perMinute: number }
export interface Decision { allowed: boolean; remaining: number; retryAfterMs: number }

/** Allows short bursts, and `perMinute` on average. Shared by all servers. */
export async function takeToken(redis: Redis, limit: Limit, who: string): Promise<Decision> {
  const [allowed, remaining, retryAfterMs] = await redis.eval(TAKE, 1, `limit:${limit.name}:${who}`, limit.burst, limit.perMinute / 60_000) as [number, number, number];
  return { allowed: allowed === 1, remaining, retryAfterMs };
}

export interface RateLimitOptions extends Limit {
  who: (req: Request) => string;
  /** 'allow' keeps the shop open if Redis fails. Choose 'refuse' for login and one-time codes. */
  whenRedisFails: 'allow' | 'refuse';
  onError: (error: unknown) => void;
}
export function rateLimit(redis: Redis, options: RateLimitOptions): RequestHandler {
  return async (req, res, next) => {
    let decision: Decision;
    try {
      decision = await takeToken(redis, options, options.who(req));
    } catch (error) {
      options.onError(error);
      if (options.whenRedisFails === 'allow') return next();
      res.status(503).json({ error: { code: 'TRY_LATER' } });
      return;
    }
    if (decision.allowed) return next();
    res.set('retry-after', String(Math.ceil(decision.retryAfterMs / 1000))).status(429).json({ error: { code: 'RATE_LIMITED' } });
  };
}
