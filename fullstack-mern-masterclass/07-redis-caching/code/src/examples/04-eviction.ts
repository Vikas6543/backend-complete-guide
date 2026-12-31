// npm run ex src/examples/04-eviction.ts
// LFU keeps what is used OFTEN. LRU keeps what was used RECENTLY, but its clock
// counts whole seconds, so a loop this short could not show it.
import { Redis } from 'ioredis';
import { startTempRedis } from '../dev/temp-redis.ts';

for (const policy of ['noeviction', 'allkeys-lfu']) {
  const server = await startTempRedis(['--maxmemory', '5mb', '--maxmemory-policy', policy]);
  const redis = new Redis(server.url);
  let refused = '';
  let written = 0;
  await redis.set('popular', 'yes');
  for (; written < 10_000; written++) {
    try { await redis.set(`k:${written}`, 'x'.repeat(1_000)); } catch (error) { refused = (error as Error).message; break; }
    if (written % 20 === 0) await redis.get('popular').catch(() => {}); // read often
  }
  console.log(`${policy}: wrote ${written}, still there ${await redis.dbsize()}, popular key: ${await redis.get('popular')}${refused && `, then: ${refused}`}`);
  redis.disconnect();
  await server.stop();
}
