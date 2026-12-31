// npm run ex src/examples/03-stampede.ts
import { setTimeout as sleep } from 'node:timers/promises';
import { Cache } from '../cache/cache.ts';
import { startTempRedis } from '../dev/temp-redis.ts';
import { connectForRequests } from '../redis.ts';

const server = await startTempRedis();
const onError = (error: unknown) => console.error(error);
// Four connections and four caches, like four servers.
const connections = await Promise.all([1, 2, 3, 4].map(() => connectForRequests(server.url, onError)));

let queries = 0;
const slowQuery = async () => { queries++; await sleep(200); return { name: 'Keyboard' }; };

const naive = async (redis: (typeof connections)[number]) => {
  const cached = await redis.get('stampede:naive');
  if (cached) return JSON.parse(cached) as unknown;
  const value = await slowQuery();
  await redis.set('stampede:naive', JSON.stringify(value), 'EX', 60);
  return value;
};
await Promise.all(Array.from({ length: 200 }, (_, i) => naive(connections[i % 4]!)));
console.log('simple cache-aside, 200 requests:', queries, 'database queries');

queries = 0;
const caches = connections.map((redis) => new Cache(redis, { prefix: 'stampede:v1', ttlMs: 60_000, missingTtlMs: 5_000, onError }));
await Promise.all(Array.from({ length: 200 }, (_, i) => caches[i % 4]!.getOrLoad('kb', slowQuery)));
console.log('with a lease,       200 requests:', queries, 'database query');

for (const redis of connections) await redis.quit();
await server.stop();
