import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createEmailQueue, createEmailWorker, InvalidAddressError, type Mailer } from '../src/jobs/order-emails.ts';
import { setupRedis } from './helpers.ts';

const t = await setupRedis();

function setup(send: Mailer['send']) {
  const prefix = t.prefix();
  const connection = t.connectForWaiting();
  const dead: string[] = [];
  const emails = createEmailQueue({ connection, prefix, backoffMs: 5 });
  const start = () => createEmailWorker({
    connection, prefix, mailer: { send }, onDead: (id, reason) => dead.push(`${id}: ${reason}`), onError: () => {},
    findOrder: async (id) => (id === 'none' ? null : { email: `${id}@example.com` }),
  });
  const until = async (done: () => boolean | Promise<boolean>) => {
    const limit = Date.now() + 8_000;
    while (!(await done())) { assert.ok(Date.now() < limit, 'took too long'); await sleep(10); }
  };
  return { emails, dead, start, until };
}
test('a job is retried with the same key until it succeeds; duplicates are ignored', async () => {
  const keys: string[] = [];
  const { emails, start, until, dead } = setup(async ({ key }) => { keys.push(key); if (keys.length < 3) throw new Error('busy'); });
  await emails.orderConfirmed('o1');
  await emails.orderConfirmed('o1');
  const worker = start(); // jobs wait until a worker exists
  await until(async () => (await emails.queue.getCompletedCount()) === 1);
  await emails.orderConfirmed('o1');
  await sleep(50);
  assert.deepEqual(keys, Array(3).fill('order-confirmed-o1'));
  assert.deepEqual(dead, []);
  await worker.close(); await emails.queue.close();
});
test('hopeless jobs are not retried, others stop after five attempts', async () => {
  const tries: Record<string, number> = {};
  const { emails, start, until, dead } = setup(async ({ to }) => {
    tries[to] = (tries[to] ?? 0) + 1;
    throw to.startsWith('bad') ? new InvalidAddressError('no such mailbox') : new Error('provider down');
  });
  const worker = start();
  for (const id of ['bad', 'o2', 'none']) await emails.orderConfirmed(id);
  await until(() => dead.length === 3);
  assert.deepEqual(tries, { 'bad@example.com': 1, 'o2@example.com': 5 });
  assert.deepEqual(dead.sort(), ['order-confirmed-bad: no such mailbox', 'order-confirmed-none: Order none does not exist', 'order-confirmed-o2: provider down']);
  assert.equal(await emails.queue.getFailedCount(), 3);
  await worker.close(); await emails.queue.close();
});
test('closing the worker waits for the current job', async () => {
  let finished = false, started = false;
  const { emails, start, until } = setup(async () => { started = true; await sleep(200); finished = true; });
  const worker = start();
  await emails.orderConfirmed('o3');
  await until(() => started);
  await worker.close();
  assert.equal(finished, true);
  await emails.queue.close();
});
test('three servers create one schedule', async () => {
  const { emails } = setup(async () => {});
  await Promise.all([1, 2, 3].map(() => emails.scheduleDailyReport()));
  assert.equal((await emails.queue.getJobSchedulers()).length, 1);
  await emails.queue.close();
});
