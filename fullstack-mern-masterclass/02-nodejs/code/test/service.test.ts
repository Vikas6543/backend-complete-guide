import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createLogger } from '../src/lib/logger.ts';
import { createService } from '../src/lib/service.ts';
import { WorkerPool } from '../src/lib/worker-pool.ts';

async function start() {
  const pool = new WorkerPool<number, number>(new URL('../src/workers/primes.mjs', import.meta.url), 1);
  const service = createService({ logger: createLogger('silent'), pool });
  service.server.listen(0, '127.0.0.1');
  await once(service.server, 'listening');
  return { ...service, base: `http://127.0.0.1:${(service.server.address() as AddressInfo).port}` };
}
test('routes, validation and request ids', async () => {
  const { base, shutdown } = await start();
  try {
    assert.deepEqual(await (await fetch(`${base}/primes?limit=100`)).json(), { limit: 100, primes: 25 });
    for (const q of ['', '?limit=abc', '?limit=-1', '?limit=99999999']) assert.equal((await fetch(`${base}/primes${q}`)).status, 400);
    assert.equal((await fetch(`${base}/nope`)).status, 404);
    assert.equal((await fetch(`${base}/readyz`)).status, 200);
    const id = async (value: string) => (await fetch(`${base}/livez`, { headers: { 'x-request-id': value } })).headers.get('x-request-id');
    assert.equal(await id('abc-1'), 'abc-1');
    assert.notEqual(await id('bad id {}'), 'bad id {}');
  } finally { await shutdown(1_000); }
});
test('health checks stay fast while a worker is busy', async () => {
  const { base, shutdown } = await start();
  try {
    const slow = fetch(`${base}/primes?limit=3000000`);
    const begun = performance.now();
    await fetch(`${base}/livez`);
    const health = performance.now() - begun;
    assert.equal((await slow).status, 200);
    assert.ok(health < (performance.now() - begun) / 2, `health took ${health}ms`);
  } finally { await shutdown(1_000); }
});
test('shutdown lets a request in progress finish, then refuses new ones', async () => {
  const { base, server, shutdown } = await start();
  const received = once(server, 'request');
  const slow = fetch(`${base}/primes?limit=2000000`);
  await received;
  const stopped = shutdown(10_000);
  assert.equal((await slow).status, 200);
  const answered = performance.now();
  await stopped;
  assert.ok(performance.now() - answered < 1_000, 'must not wait for keep-alive to expire');
  await assert.rejects(fetch(`${base}/livez`));
});
