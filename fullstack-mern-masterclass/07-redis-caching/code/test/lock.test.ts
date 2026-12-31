import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { LockBusyError, withLock } from '../src/locks/lock.ts';
import { setupRedis } from './helpers.ts';

const t = await setupRedis();
const [a, b] = [await t.connect(), await t.connect()];

test('one at a time, and the fence number grows', async () => {
  const name = t.prefix();
  let active = 0, peak = 0;
  const fences: number[] = [];
  await Promise.all(Array.from({ length: 8 }, (_, i) => withLock(i % 2 ? a : b, name, { ttlMs: 2_000, waitMs: 10_000 }, async ({ fence }) => {
    peak = Math.max(peak, ++active); fences.push(fence); await sleep(5); active--;
  })));
  assert.equal(peak, 1);
  assert.deepEqual(fences, [1, 2, 3, 4, 5, 6, 7, 8]);
});
test('without waiting, a busy lock is reported; after an error it is free', async () => {
  const name = t.prefix();
  await withLock(a, name, { ttlMs: 2_000 }, async () => { await assert.rejects(withLock(b, name, { ttlMs: 2_000 }, async () => {}), LockBusyError); });
  await assert.rejects(withLock(a, name, { ttlMs: 2_000 }, async () => { throw new Error('work failed'); }), /work failed/);
  assert.equal(await withLock(b, name, { ttlMs: 2_000 }, async () => 'free'), 'free');
});
test('long work keeps its lock', async () => {
  const name = t.prefix();
  await withLock(a, name, { ttlMs: 300 }, async ({ signal }) => {
    await sleep(900);
    assert.equal(signal.aborted, false);
    await assert.rejects(withLock(b, name, { ttlMs: 300 }, async () => {}), LockBusyError);
  });
});
test('a lost lock is noticed, and the new owner keeps theirs', async () => {
  const name = t.prefix();
  await withLock(a, name, { ttlMs: 300 }, async ({ signal }) => {
    await b.set(`lock:{${name}}`, 'someone else', 'PX', 5_000); // as after an expiry
    await sleep(250);
    assert.equal(signal.aborted, true);
  });
  assert.equal(await b.get(`lock:{${name}}`), 'someone else');
});
