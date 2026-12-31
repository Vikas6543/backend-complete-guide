import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { MongoQueue } from '../src/jobs/mongo-queue.ts';
import { Scheduler } from '../src/jobs/scheduler.ts';
import { setupMongo } from './helpers.ts';

const { client, newDb } = await setupMongo();

test('queue: each entry once, also with three workers; duplicates are ignored', async () => {
  const queue = new MongoQueue<number>(newDb(), 'q');
  for (let i = 0; i < 20; i++) await queue.add(`job-${i}`, i);
  assert.equal(await queue.add('job-3', 3), false);
  const seen: number[] = [];
  await Promise.all([1, 2, 3].map(() => queue.process(async (n) => { seen.push(n); await sleep(1); })));
  assert.deepEqual(seen.sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i));
});
test('queue: adding belongs to the transaction', async () => {
  const db = newDb();
  const queue = new MongoQueue<string>(db, 'q');
  await queue.createIndexes();
  await assert.rejects(client.withSession((s) => s.withTransaction(async () => { await queue.add('a', 'x', s); throw new Error('rolled back'); })));
  assert.deepEqual(await queue.counts(), { waiting: 0, dead: 0 });
});
test('queue: waits before repeating, and gives up in the end', async () => {
  const queue = new MongoQueue<string>(newDb(), 'q', { maxAttempts: 2, backoffMs: 60 });
  await queue.add('a', 'x');
  const attempts: number[] = [];
  const work = () => queue.process(async (_d, { attempt }) => { attempts.push(attempt); throw new Error('no'); });
  await work(); await work();
  assert.deepEqual(attempts, [1]); // not due yet
  await sleep(80);
  await work();
  assert.deepEqual([attempts, await queue.counts()], [[1, 2], { waiting: 0, dead: 1 }]);
});
test('scheduler: once per slot on many servers, again in the next slot, and after a failure', async () => {
  const db = newDb();
  const servers = [new Scheduler(db), new Scheduler(db), new Scheduler(db)];
  const slots: string[] = [];
  const hour = 3600_000, noon = Date.parse('2026-01-05T12:00:00Z');
  const tick = (now: number) => Promise.all(servers.map((s) => s.runDue('report', hour, async (slot) => { slots.push(slot.toISOString()); await sleep(5); }, now)));
  await tick(noon + 5_000); await tick(noon + 15_000); await tick(noon + hour);
  assert.deepEqual(slots, ['2026-01-05T12:00:00.000Z', '2026-01-05T13:00:00.000Z']);
  await assert.rejects(servers[0]!.runDue('other', hour, async () => { throw new Error('failed'); }, noon));
  assert.equal(await servers[1]!.runDue('other', hour, async () => {}, noon), 'ran');
});
