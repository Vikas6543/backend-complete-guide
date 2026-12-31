import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { takeToken } from '../src/limits/rate-limit.ts';
import { setupRedis } from './helpers.ts';

const t = await setupRedis();
const servers = [await t.connect(), await t.connect()];

test('two servers share one limit, also for parallel requests', async () => {
  const limit = { name: t.prefix(), burst: 10, perMinute: 6 };
  const results = await Promise.all(Array.from({ length: 40 }, (_, i) => takeToken(servers[i % 2]!, limit, 'asha')));
  assert.equal(results.filter((r) => r.allowed).length, 10);
  const refused = results.find((r) => !r.allowed)!;
  assert.ok(refused.retryAfterMs > 8_000 && refused.retryAfterMs <= 10_000, String(refused.retryAfterMs));
  assert.equal((await takeToken(servers[0]!, limit, 'ravi')).allowed, true);
});
test('tokens come back over time, and unused buckets disappear', async () => {
  const limit = { name: t.prefix(), burst: 2, perMinute: 600 }; // one every 100 ms
  const take = async () => (await takeToken(servers[0]!, limit, 'x')).allowed;
  assert.deepEqual([await take(), await take(), await take()], [true, true, false]);
  await sleep(130);
  assert.deepEqual([await take(), await take()], [true, false]);
  await sleep(300);
  assert.equal(await servers[0]!.exists(`limit:${limit.name}:x`), 0);
});
