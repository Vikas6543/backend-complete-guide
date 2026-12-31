import { randomUUID } from 'node:crypto';
import { after } from 'node:test';
import type { Redis } from 'ioredis';
import { startTempRedis } from '../src/dev/temp-redis.ts';
import { connectForRequests, connectForWaiting } from '../src/redis.ts';

/** One private Redis per test file. A new prefix for every test keeps them apart. */
export async function setupRedis() {
  const server = await startTempRedis();
  const open: Redis[] = [];
  after(async () => { for (const c of open) c.disconnect(); await server.stop(); });
  return {
    url: server.url,
    prefix: () => `test-${randomUUID()}`,
    async connect() { const c = await connectForRequests(server.url, () => {}); open.push(c); return c; },
    connectForWaiting() { const c = connectForWaiting(server.url, () => {}); open.push(c); return c; },
  };
}
/** A promise that the test finishes by hand, to control the order of events. */
export function gate<T>() { return Promise.withResolvers<T>(); }
/** Not events.once(): that rejects on "error", which comes first when a server disappears. */
export const closed = (redis: Redis) => new Promise<void>((resolve) => { redis.once('close', () => resolve()); });
