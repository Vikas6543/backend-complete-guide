// npm run ex src/examples/01-data-structures.ts
import { Redis } from 'ioredis';
import { startTempRedis } from '../dev/temp-redis.ts';

const server = await startTempRedis();
const redis = new Redis(server.url, { keyPrefix: 'example:' });

await redis.set('otp:asha', '482913', 'EX', 300);
console.log('string with expiry:', await redis.get('otp:asha'), 'seconds left:', await redis.ttl('otp:asha'));
console.log('counter:', await redis.incr('visits'), await redis.incr('visits'));

await redis.hset('cart:asha', { keyboard: 1, mouse: 2 });
await redis.hincrby('cart:asha', 'mouse', 1);
console.log('hash (cart):', await redis.hgetall('cart:asha')); // values come back as text

await redis.lpush('recent:asha', 'keyboard', 'mouse', 'desk', 'lamp');
await redis.ltrim('recent:asha', 0, 2); // keep the latest three
console.log('list (recently viewed):', await redis.lrange('recent:asha', 0, -1));

await redis.sadd('online', 'asha', 'ravi', 'asha');
console.log('set (online):', await redis.scard('online'), 'users, is ravi online?', await redis.sismember('online', 'ravi'));

await redis.zadd('sales', 40, 'keyboard', 95, 'mouse', 12, 'desk');
await redis.zincrby('sales', 60, 'keyboard');
console.log('sorted set (bestsellers):', await redis.zrevrange('sales', 0, 1, 'WITHSCORES'));

await redis.xadd('orders', '*', 'orderId', 'o1', 'status', 'placed');
await redis.xadd('orders', '*', 'orderId', 'o1', 'status', 'paid');
console.log('stream (log of events):', (await redis.xrange('orders', '-', '+')).map(([, fields]) => fields.join(' ')));

const visitors = Array.from({ length: 50_000 }, (_, i) => `visitor-${i}`);
for (let i = 0; i < visitors.length; i += 5_000) {
  await redis.pfadd('unique', ...visitors.slice(i, i + 5_000));
  await redis.sadd('unique-exact', ...visitors.slice(i, i + 5_000));
}
console.log('hyperloglog: about', await redis.pfcount('unique'), 'of 50000 visitors, bytes:', await redis.memory('USAGE', 'unique'), 'instead of', await redis.memory('USAGE', 'unique-exact'));

await redis.quit();
await server.stop();
