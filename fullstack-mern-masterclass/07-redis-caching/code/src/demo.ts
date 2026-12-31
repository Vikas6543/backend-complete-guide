// npm run demo
// Starts Redis, MongoDB, the API and a worker, sends requests, and stops everything.
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { MongoClient } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp, type Product } from './app.ts';
import { Cache } from './cache/cache.ts';
import { startTempRedis } from './dev/temp-redis.ts';
import { createEmailQueue, createEmailWorker } from './jobs/order-emails.ts';
import { connectForRequests, connectForWaiting } from './redis.ts';

const onError = (error: unknown) => console.error(error);
const [redisServer, mongoServer] = await Promise.all([startTempRedis(), MongoMemoryServer.create()]);
const redis = await connectForRequests(redisServer.url, onError);
const waiting = connectForWaiting(redisServer.url, onError);
const mongo = await new MongoClient(mongoServer.getUri()).connect();
const products = mongo.db('shop').collection<Product>('products');
await products.insertOne({ _id: 'kb-1', name: 'Keyboard', pricePaise: 499_900 });

const cache = new Cache(redis, { prefix: 'demo:products:v1', ttlMs: 60_000, missingTtlMs: 5_000, onError });
const emails = createEmailQueue({ connection: waiting, prefix: 'demo', backoffMs: 50 });
let attempts = 0;
const worker = createEmailWorker({
  connection: waiting, prefix: 'demo', onError, onDead: (id, reason) => console.log('dead job', id, reason),
  findOrder: async () => ({ email: 'asha@example.com' }),
  mailer: { async send({ to, subject }) { if (++attempts === 1) throw new Error('mail server busy'); console.log(`worker: attempt ${attempts}, sent "${subject}" to ${to}`); } },
});
const server = createApp({ redis, products, cache, orderConfirmed: emails.orderConfirmed, onError }).listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const price = async () => ((await (await fetch(`${base}/products/kb-1`)).json()) as { data: Product }).data.pricePaise;

await Promise.all(Array.from({ length: 40 }, price));
console.log('40 requests at once ->', cache.stats.loads, 'database query');
await fetch(`${base}/products/kb-1`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"pricePaise":449900}' });
console.log('price right after an update:', await price());

const finished = once(worker, 'completed');
console.log('email request answered with', (await fetch(`${base}/orders/o1/confirmation-email`, { method: 'POST' })).status);
await finished;

const statuses = (await Promise.all(Array.from({ length: 80 }, () => fetch(`${base}/products/kb-1`)))).map((r) => r.status);
console.log('80 more requests at once: 200 x', statuses.filter((s) => s === 200).length, ', 429 x', statuses.filter((s) => s === 429).length);

server.close();
server.closeAllConnections();
await worker.close(); // finishes the current job first
await emails.queue.close();
await Promise.all([redis.quit(), waiting.quit(), mongo.close()]);
await Promise.all([redisServer.stop(), mongoServer.stop()]);
