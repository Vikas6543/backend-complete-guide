import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { mapLimit, retry } from '../src/lib/async.ts';
import { importOrders, type OrderRow } from '../src/solutions/import-orders.ts';
import { promiseAll } from '../src/solutions/promise-all.ts';
import { TtlCache } from '../src/solutions/ttl-cache.ts';
import { buildPath } from '../src/solutions/types.ts';

test('promiseAll keeps order, handles empty input, rejects', async () => {
  assert.deepEqual(await promiseAll([sleep(10, 'a'), 'b']), ['a', 'b']);
  assert.deepEqual(await promiseAll([]), []);
  await assert.rejects(promiseAll([Promise.reject(new Error('no')), sleep(5)]), /no/);
});

test('mapLimit stops starting work after a failure', async () => {
  const started: number[] = [];
  await assert.rejects(mapLimit([0, 1, 2, 3, 4, 5], 2, async (n) => {
    started.push(n);
    await sleep(n === 0 ? 1 : 10);
    if (n === 0) throw new Error('stop');
  }), /stop/);
  await sleep(30);
  assert.deepEqual(started, [0, 1]);
});

test('retry gives up at once on permanent errors', async () => {
  let calls = 0;
  await assert.rejects(retry(async () => { calls++; throw new Error('400'); }, { shouldRetry: () => false }));
  assert.equal(calls, 1);
});

test('TtlCache: single flight, expiry, bound, failures not cached', async () => {
  let now = 0;
  let loads = 0;
  const cache = new TtlCache<number>({ ttlMs: 100, maxEntries: 2, now: () => now });
  const load = async () => { await sleep(1); return ++loads; };
  assert.deepEqual(await Promise.all([cache.getOrLoad('a', load), cache.getOrLoad('a', load)]), [1, 1]);
  now = 101;
  assert.equal(await cache.getOrLoad('a', load), 2);
  await cache.getOrLoad('b', load);
  await cache.getOrLoad('c', load);
  assert.equal(cache.size, 2);
  await assert.rejects(cache.getOrLoad('x', async () => { throw new Error('db'); }));
  assert.equal(await cache.getOrLoad('x', async () => 7), 7);
});

test('buildPath encodes parameters', () => {
  assert.equal(buildPath('/users/:userId/orders/:orderId', { userId: 'a/b', orderId: '7' }), '/users/a%2Fb/orders/7');
});

test('importOrders batches valid rows and reports bad ones', async () => {
  const csv = 'sku,quantity\r\nABC-1,2\r\nABC-2,\r\nAB,1\r\n\r\nABC-3,101\r\nABC-4,5\r\nABC-5,1,9\r\nABC-6,3';
  const batches: OrderRow[][] = [];
  const summary = await importOrders(Readable.from([csv]), async (rows) => { batches.push(rows); }, { batchSize: 2 });
  assert.deepEqual(batches.map((b) => b.map((r) => r.sku)), [['ABC-1', 'ABC-4'], ['ABC-6']]);
  assert.equal(summary.imported, 3);
  assert.equal(summary.rejected, 4);
  assert.deepEqual(summary.sampleErrors.map((e) => e.line), [3, 4, 6, 8]);
});

test('importOrders surfaces source, database, header and abort failures', async () => {
  const good = () => Readable.from(['sku,quantity\nABC-1,1\n']);
  const noop = async () => {};
  const broken = Readable.from((async function* () { yield 'sku,quantity\n'; throw new Error('disk'); })());
  await assert.rejects(importOrders(broken, noop), /disk/);
  await assert.rejects(importOrders(good(), async () => { throw new Error('db down'); }), /db down/);
  await assert.rejects(importOrders(Readable.from(['a,b\n']), noop), /Expected header/);
  await assert.rejects(importOrders(good(), noop, { signal: AbortSignal.abort() }), { name: 'AbortError' });
});
