import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { MongoClient, type Collection } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp, type Product } from '../src/app.ts';
import { Cache } from '../src/cache/cache.ts';
import { startTempRedis } from '../src/dev/temp-redis.ts';
import { connectForRequests } from '../src/redis.ts';
import { closed } from './helpers.ts';

let mongo: MongoMemoryServer, client: MongoClient, products: Collection<Product>;
before(async () => {
  mongo = await MongoMemoryServer.create();
  client = await new MongoClient(mongo.getUri()).connect();
  products = client.db('shop').collection<Product>('products');
});
after(async () => { await client.close(); await mongo.stop(); });

async function start(requestsPerMinute = 60_000) {
  const server = await startTempRedis(['--loglevel', 'warning']);
  const redis = await connectForRequests(server.url, () => {});
  const cache = new Cache(redis, { prefix: 'products:v1', ttlMs: 60_000, missingTtlMs: 5_000, onError: () => {} });
  const http = createApp({ redis, products, cache, orderConfirmed: async () => {}, onError: () => {}, requestsPerMinute }).listen(0, '127.0.0.1');
  await once(http, 'listening');
  const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, ...(body !== undefined && { body: JSON.stringify(body) }) });
    return { status: res.status, body: await res.json() as { data?: Product }, retryAfter: res.headers.get('retry-after') };
  };
  let stopped = false;
  const stopRedis = async () => { if (!stopped) { stopped = true; const gone = closed(redis); await server.stop(); await gone; } };
  return { call, cache, stopRedis, async stop() { http.closeAllConnections(); http.close(); await stopRedis(); redis.disconnect(); } };
}
test('404 is cached, but creating the product makes it visible at once; updates too', async () => {
  const { call, cache, stop } = await start();
  try {
    assert.deepEqual([(await call('GET', '/products/kb')).status, (await call('GET', '/products/kb')).status, cache.stats.loads], [404, 404, 1]);
    assert.equal((await call('POST', '/products', { _id: 'kb', name: 'Keyboard', pricePaise: 100 })).status, 201);
    assert.equal((await call('GET', '/products/kb')).body.data?.pricePaise, 100);
    assert.equal((await call('PATCH', '/products/kb', { pricePaise: 90 })).status, 200);
    assert.equal((await call('GET', '/products/kb')).body.data?.pricePaise, 90);
    assert.equal((await call('POST', '/products', { _id: 'kb', name: 'Again', pricePaise: 1 })).status, 409);
    assert.equal((await call('GET', '/products/NOT%20VALID')).status, 400);
    assert.equal((await call('PATCH', '/products/kb', {})).status, 400);
  } finally { await stop(); }
});
test('the shop stays open when Redis stops', async () => {
  const { call, stopRedis, stop } = await start();
  try {
    await products.insertOne({ _id: 'desk', name: 'Desk', pricePaise: 5 });
    assert.equal((await call('GET', '/products/desk')).status, 200);
    await stopRedis();
    assert.equal((await call('GET', '/products/desk')).status, 200);
  } finally { await stop(); }
});
test('too many requests get 429 and a waiting time', async () => {
  const { call, stop } = await start(6);
  try {
    const results = await Promise.all(Array.from({ length: 70 }, () => call('GET', '/products/none')));
    assert.equal(results.filter((r) => r.status === 429).length, 10);
    assert.equal(results.find((r) => r.status === 429)?.retryAfter, '10');
  } finally { await stop(); }
});
