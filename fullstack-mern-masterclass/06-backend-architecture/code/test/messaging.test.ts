import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { JobQueue, PermanentError } from '../src/messaging/job-queue.ts';
import { createWebhookReceiver, signWebhook, verifyWebhook } from '../src/messaging/webhooks.ts';

const options = { maxAttempts: 3, backoffMs: 1, concurrency: 2 };
test('queue: retries, gives up, skips retries for permanent errors, ignores duplicates', async () => {
  const runs: Record<string, number> = {};
  const queue = new JobQueue<string>(async ({ data }) => {
    runs[data] = (runs[data] ?? 0) + 1;
    if (data === 'flaky' && runs[data] < 3) throw new Error('timeout');
    if (data === 'broken') throw new Error('still down');
    if (data === 'invalid') throw new PermanentError('bad address');
  }, options);
  for (const name of ['ok', 'flaky', 'broken', 'invalid', 'ok']) queue.add(name, name);
  await queue.drained();
  assert.deepEqual(runs, { ok: 1, flaky: 3, broken: 3, invalid: 1 });
  assert.deepEqual(queue.dead.map((d) => d.job.data).sort(), ['broken', 'invalid']);
});
test('queue: never exceeds its concurrency', async () => {
  let active = 0, peak = 0;
  const queue = new JobQueue<number>(async () => { peak = Math.max(peak, ++active); await sleep(3); active--; }, options);
  for (let i = 0; i < 10; i++) queue.add(String(i), i);
  await queue.drained();
  assert.equal(peak, 2);
});
test('webhook signatures: valid, changed, old, wrong key, malformed', () => {
  const body = '{"id":"e1","type":"payment.captured"}';
  const header = signWebhook('s', body);
  assert.equal(verifyWebhook('s', body, header), true);
  assert.equal(verifyWebhook('s', body.replace('captured', 'refunded'), header), false);
  assert.equal(verifyWebhook('other', body, header), false);
  assert.equal(verifyWebhook('s', body, header, Date.now() + 10 * 60_000), false);
  assert.equal(verifyWebhook('s', body, header.replace(/t=\d+/, 't=1')), false);
  assert.equal(verifyWebhook('s', body, 'nonsense'), false);
});
test('receiver ignores repeats, and can accept again if queueing failed', () => {
  const queued: string[] = [];
  let down = true;
  const receive = createWebhookReceiver('s', (id) => { if (down) throw new Error('queue down'); queued.push(id); });
  const body = '{"id":"e1","type":"x"}';
  assert.throws(() => receive(body, signWebhook('s', body)));
  down = false;
  assert.equal(receive(body, signWebhook('s', body)), 'accepted');
  assert.equal(receive(body, signWebhook('s', body)), 'duplicate');
  assert.equal(receive(body, 't=1,v1=00'), 'invalid');
  assert.deepEqual(queued, ['e1']);
});
