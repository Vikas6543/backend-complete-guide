// npm run ex src/examples/02-round-trips.ts
import { Redis } from 'ioredis';
import { startTempRedis } from '../dev/temp-redis.ts';

const server = await startTempRedis();
const redis = new Redis(server.url);
const keys = Array.from({ length: 2_000 }, (_, i) => `trip:${i}`);
await redis.mset(Object.fromEntries(keys.map((k) => [k, 'x'.repeat(100)])));

async function measure(name: string, work: () => Promise<unknown>): Promise<void> {
  const times: number[] = [];
  for (let i = 0; i < 7; i++) { const t = performance.now(); await work(); times.push(performance.now() - t); }
  console.log(name.padEnd(32), `${times.sort((a, b) => a - b)[3]!.toFixed(1)} ms`); // the median
}
await measure('one after another', async () => { for (const key of keys) await redis.get(key); });
await measure('pipeline', async () => { const p = redis.pipeline(); for (const key of keys) p.get(key); await p.exec(); });
await measure('one MGET', () => redis.mget(keys));

await redis.quit();
await server.stop();
