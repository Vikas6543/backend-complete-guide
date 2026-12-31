import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { contract } from '../src/api/contract.ts';
import { createApiServer } from '../src/api/server.ts';

const logged: unknown[] = [];
const server = createApiServer(contract, {
  listOrders: async () => { throw new Error('mongodb://user:pw@host is down'); },
  // passwordHash is not in the contract and must never reach the client
  createOrder: async ({ body }) => ({ id: 'o1', createdAt: new Date(0).toISOString(), passwordHash: 'x', ...body }),
}, (error) => logged.push(error));
let base = '';

before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

const post = (body: string) => fetch(`${base}/v1/orders`, { method: 'POST', body });

test('creates an order and strips fields outside the contract', async () => {
  const res = await post(JSON.stringify({ sku: 'ABC-1', quantity: 2 }));
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), { id: 'o1', sku: 'ABC-1', quantity: 2, createdAt: '1970-01-01T00:00:00.000Z' });
});
test('rejects malformed JSON, bad values and unknown fields with 400', async () => {
  for (const body of ['{', '{"sku":"ABC-1","quantity":0}', '{"sku":"ABC-1","quantity":1,"price":1}']) {
    assert.equal((await post(body)).status, 400, body);
  }
});
test('answers an oversized body with 413 instead of dropping the connection', async () => {
  const res = await post(JSON.stringify({ sku: 'x'.repeat(200_000), quantity: 1 }));
  assert.equal(res.status, 413);
});
test('hides internal details from the client but logs them', async () => {
  const res = await fetch(`${base}/v1/orders`);
  assert.equal(res.status, 500);
  assert.ok(!(await res.text()).includes('mongodb'));
  assert.match((logged[0] as Error).message, /mongodb/);
});
test('unknown route is 404', async () => {
  assert.equal((await fetch(`${base}/nope`)).status, 404);
});
