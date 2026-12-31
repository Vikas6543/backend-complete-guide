import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { MongoClient, type Collection } from 'mongodb';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { saveViewsToMongo, ViewCounter, WriteThrough, type ProductViews } from '../src/cache/write-strategies.ts';
import { setupRedis } from './helpers.ts';

const t = await setupRedis();
const redis = await t.connect();
let server: MongoMemoryServer, client: MongoClient, products: Collection<ProductViews>;
before(async () => {
  server = await MongoMemoryServer.create();
  client = await new MongoClient(server.getUri()).connect();
  products = client.db('shop').collection<ProductViews>('views');
});
after(async () => { await client.close(); await server.stop(); });

test('write-through: the newest version wins, whatever the order of arrival', async () => {
  let version = 0;
  const settings = new WriteThrough<{ version: number; theme: string }>(redis, { prefix: t.prefix(), ttlMs: 60_000, save: async (_id, c) => ({ theme: 'light', ...c, version: ++version }) });
  await settings.update('u1', { theme: 'dark' });
  assert.deepEqual(await settings.get('u1'), { theme: 'dark', version: 1 });
  assert.equal(await settings.put('u1', { version: 3, theme: 'blue' }), true);
  assert.equal(await settings.put('u1', { version: 2, theme: 'late' }), false);
  assert.equal((await settings.get('u1'))?.theme, 'blue');
});
test('write-behind: counts arrive once, even if a flush dies after saving', async () => {
  await products.insertMany([{ _id: 'kb', views: 0, batches: [] }, { _id: 'ms', views: 5, batches: [] }]);
  const counter = new ViewCounter(redis, t.prefix());
  const save = saveViewsToMongo(products);
  await Promise.all([...Array(30).fill('kb'), ...Array(3).fill('ms')].map((id: string) => counter.add(id)));

  await assert.rejects(counter.flush(async (id, counts) => { await save(id, counts); throw new Error('crash'); }), /crash/);
  await counter.add('kb'); // arrives while the first batch is unfinished
  assert.equal(await counter.flush(save), 2);
  assert.equal(await counter.flush(save), 0);
  assert.deepEqual((await products.find().sort({ _id: 1 }).toArray()).map((p) => p.views), [31, 8]);
});
