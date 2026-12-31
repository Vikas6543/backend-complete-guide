import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Cache, type CacheOptions } from '../src/cache/cache.ts';
import { TwoLevelCache } from '../src/cache/two-level-cache.ts';
import { startTempRedis } from '../src/dev/temp-redis.ts';
import { connectForRequests } from '../src/redis.ts';
import { closed, gate, setupRedis } from './helpers.ts';

const t = await setupRedis();
const redis = await t.connect();
const redis2 = await t.connect();
const options = (over: Partial<CacheOptions> = {}): CacheOptions => ({ prefix: t.prefix(), ttlMs: 60_000, missingTtlMs: 5_000, onError: (e) => { throw e; }, ...over });

test('loads once, then answers from Redis, also for null', async () => {
  const cache = new Cache(redis, options());
  let loads = 0;
  for (let i = 0; i < 3; i++) assert.deepEqual(await cache.getOrLoad('a', async () => { loads++; return { n: 1 }; }), { n: 1 });
  for (let i = 0; i < 3; i++) assert.equal(await cache.getOrLoad('b', async () => { loads++; return null; }), null);
  assert.equal(loads, 2);
});
test('missing values get their own, shorter lifetime', async () => {
  const o = options();
  const cache = new Cache(redis, o);
  await cache.getOrLoad('a', async () => 1);
  await cache.getOrLoad('b', async () => null);
  const [found, missing] = [await redis.pttl(`${o.prefix}:{a}`), await redis.pttl(`${o.prefix}:{b}`)];
  assert.ok(found > 53_000 && found <= 66_000, String(found));
  assert.ok(missing > 4_000 && missing <= 5_500, String(missing));
});
test('stampede: many requests on two servers cause one load', async () => {
  const o = options();
  const caches = [new Cache(redis, o), new Cache(redis2, o)];
  let loads = 0;
  const load = async () => { loads++; await sleep(100); return 'v'; };
  const values = await Promise.all(Array.from({ length: 100 }, (_, i) => caches[i % 2]!.getOrLoad('hot', load)));
  assert.ok(values.every((v) => v === 'v'));
  assert.equal(loads, 1);
});
test('a value read before an update is not stored after it', async () => {
  const o = options();
  const [reader, writer] = [new Cache(redis, o), new Cache(redis2, o)];
  const query = gate<string>();
  const began = gate<void>();
  const slowRead = reader.getOrLoad('p', () => { began.resolve(); return query.promise; }); // 1. reads "old"
  await began.promise;
  await writer.invalidate('p');                                                             // 2. update happens
  query.resolve('old');                                                                     // 3. slow read finishes
  assert.equal(await slowRead, 'old');
  assert.equal(await reader.getOrLoad('p', async () => 'new'), 'new');
});
test('a failed load is not cached and frees the lease', async () => {
  const cache = new Cache(redis, options());
  await assert.rejects(cache.getOrLoad('x', async () => { throw new Error('db down'); }), /db down/);
  const started = performance.now();
  assert.equal(await cache.getOrLoad('x', async () => 'ok'), 'ok');
  assert.ok(performance.now() - started < 500);
});
test('a loader that hangs does not block the others for long', async () => {
  const o = options({ waitMs: 100 });
  const hanging = gate<string>();
  const first = new Cache(redis, o).getOrLoad('x', () => hanging.promise);
  await sleep(30);
  assert.equal(await new Cache(redis2, o).getOrLoad('x', async () => 'direct'), 'direct');
  hanging.resolve('late');
  await first;
});
test('without Redis the cache steps aside', async () => {
  const own = await startTempRedis(['--loglevel', 'warning']); // an argument forces a private server
  const errors: unknown[] = [];
  const connection = await connectForRequests(own.url, () => {});
  const cache = new Cache(connection, options({ onError: (e) => errors.push(e) }));
  assert.equal(await cache.getOrLoad('a', async () => 'from redis later'), 'from redis later');
  const gone = closed(connection);
  await own.stop();
  await gone;
  const started = performance.now();
  assert.equal(await cache.getOrLoad('a', async () => 'from database'), 'from database');
  assert.ok(performance.now() - started < 1_000);
  assert.equal(await cache.invalidate('a'), false);
  assert.ok(errors.length > 0);
  connection.disconnect();
});
test('two levels: an update on one server reaches the memory of the other', async () => {
  const o = options();
  const channel = t.prefix();
  const local = { channel, localTtlMs: 60_000, maxEntries: 2, onError: o.onError };
  const [one, two] = await Promise.all([redis, redis2].map((r) => TwoLevelCache.create(new Cache(r, o), r, t.connectForWaiting(), local)));
  let price = 1, loads = 0;
  const load = async () => { loads++; return price; };
  assert.deepEqual([await one!.getOrLoad('p', load), await two!.getOrLoad('p', load), await two!.getOrLoad('p', load)], [1, 1, 1]);
  assert.equal(loads, 1);
  price = 2;
  await one!.invalidate('p');
  await sleep(100);
  assert.deepEqual([await two!.getOrLoad('p', load), await one!.getOrLoad('p', load)], [2, 2]);
});
