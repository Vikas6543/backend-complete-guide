import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import express from 'express';
import { IdempotencyStore, idempotent } from '../src/idempotency/idempotency.ts';
import { serve, setupMongo } from './helpers.ts';

const { newDb } = await setupMongo();
async function setup(work: () => Promise<unknown>, lockMs?: number) {
  const store = new IdempotencyStore(newDb(), lockMs === undefined ? {} : { lockMs });
  await store.createIndexes();
  const app = express().use(express.json());
  app.post('/pay', idempotent(store, (req) => req.get('user') ?? 'asha', async () => ({ status: 201, body: await work() })));
  const url = await serve(app);
  const post = async (key: string, body: unknown = { a: 1 }, user = 'asha') => {
    const res = await fetch(`${url}/pay`, { method: 'POST', headers: { 'content-type': 'application/json', user, ...(key && { 'idempotency-key': key }) }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null) as unknown, replayed: res.headers.get('idempotency-replayed') };
  };
  return { store, post };
}
test('the same key gives the same answer, and the work runs once', async () => {
  let runs = 0;
  const { post } = await setup(async () => ({ number: ++runs }));
  assert.deepEqual(await post('key-0000001'), { status: 201, body: { number: 1 }, replayed: null });
  assert.deepEqual(await post('key-0000001'), { status: 201, body: { number: 1 }, replayed: 'true' });
  assert.equal((await post('key-0000001', { a: 2 })).status, 422);
  assert.deepEqual((await post('key-0000001', { a: 1 }, 'ravi')).body, { number: 2 }); // another user, another action
  assert.equal((await post('')).status, 400);
});
test('ten clicks at once run the work once', async () => {
  let runs = 0;
  const { post } = await setup(async () => { runs++; await sleep(100); return {}; });
  const statuses = (await Promise.all(Array.from({ length: 10 }, () => post('key-0000002')))).map((r) => r.status).sort();
  assert.equal(runs, 1);
  assert.deepEqual(statuses, [201, ...Array<number>(9).fill(409)]);
});
test('after an error, and after a crash, it can be tried again', async () => {
  let runs = 0;
  const { store, post } = await setup(async () => { if (++runs === 1) throw new Error('database down'); return { ok: true }; }, 50);
  assert.equal((await post('key-0000003')).status, 500);
  assert.equal((await post('key-0000003')).status, 201);
  void store.run('x', 'f', () => new Promise(() => {})); // a server that dies in the middle
  await sleep(20);
  assert.equal((await store.run('x', 'f', async () => ({ status: 200, body: 1 }))).status, 409);
  await sleep(60);
  assert.equal((await store.run('x', 'f', async () => ({ status: 200, body: 1 }))).status, 200);
});
