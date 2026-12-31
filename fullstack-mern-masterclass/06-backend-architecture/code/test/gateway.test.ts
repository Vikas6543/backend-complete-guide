import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { createGateway } from '../src/gateway/gateway.ts';

async function listen(t: TestContext, server: Server): Promise<string> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
async function setup(t: TestContext, reviews: RequestListener, products?: RequestListener) {
  const ids: unknown[] = [];
  const productServer = createServer(products ?? ((req, res) => {
    ids.push(req.headers['x-request-id']);
    res.writeHead(req.url === '/products/kb' ? 200 : 404).end('{"name":"Keyboard"}');
  }));
  const base = await listen(t, createGateway({
    products: await listen(t, productServer), reviews: await listen(t, createServer(reviews)), timeoutMs: 200, isValidToken: (x) => x === 'good',
  }));
  const get = (path: string, token = 'good') => fetch(base + path, { headers: { authorization: `Bearer ${token}` } });
  return { get, ids };
}
test('combines services and passes the request id on', async (t) => {
  const { get, ids } = await setup(t, (_req, res) => { res.end('[{"stars":5}]'); });
  const res = await get('/product-page/kb');
  assert.deepEqual(await res.json(), { product: { name: 'Keyboard' }, reviews: [{ stars: 5 }], degraded: false });
  assert.equal(ids[0], res.headers.get('x-request-id'));
  assert.equal((await get('/product-page/none')).status, 404);
  assert.equal((await get('/product-page/kb', 'bad')).status, 401);
});
test('slow or failing reviews do not break the page', async (t) => {
  for (const reviews of [() => {}, (_q, res) => { res.writeHead(500).end('{}'); }] satisfies RequestListener[]) {
    const { get } = await setup(t, reviews);
    const started = performance.now();
    const body = await (await get('/product-page/kb')).json() as { degraded: boolean; reviews: unknown };
    assert.deepEqual([body.degraded, body.reviews], [true, null]);
    assert.ok(performance.now() - started < 1_000);
  }
});
test('without products there is no page', async (t) => {
  const { get } = await setup(t, (_q, res) => { res.end('[]'); }, () => {});
  assert.equal((await get('/product-page/kb')).status, 503);
});
