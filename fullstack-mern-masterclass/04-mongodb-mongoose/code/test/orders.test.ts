import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { OrderStore } from '../src/orders/order.store.ts';
import { startMongo, type TestMongo } from './mongo.ts';

let mongo: TestMongo;
before(async () => { mongo = await startMongo(); });
after(() => mongo.stop());

async function setup(stocks: number[]) {
  const { db, products, orders } = await mongo.fresh();
  const now = new Date();
  const docs = await products.create(stocks.map((stock, i) => ({
    _id: randomUUID(), sku: `S-${i}`, name: `P${i}`, pricePaise: 100 * (i + 1), category: 'audio' as const, stock, imageUrl: null, createdAt: now, updatedAt: now,
  })));
  const ids = docs.map((d) => d._id);
  const stock = async () => Promise.all(ids.map(async (id) => (await products.findById(id).lean())?.stock));
  return { store: new OrderStore(db, products, orders), products, orders, ids: ids as [string, ...string[]], stock };
}

test('prices are calculated and copied, stock is reduced', async () => {
  const { store, products, orders, ids, stock } = await setup([5, 5]);
  const order = await store.place('c1', [{ productId: ids[0], quantity: 2 }, { productId: ids[1]!, quantity: 1 }]);
  assert.equal(order.totalPaise, 400);
  assert.deepEqual(await stock(), [3, 4]);
  await products.updateOne({ _id: ids[0] }, { $set: { pricePaise: 9_999 } });
  assert.equal((await orders.findById(order._id).lean())?.items[0]?.pricePaise, 100);
});
test('one unavailable item undoes the whole order', async () => {
  const { store, orders, ids, stock } = await setup([5, 0]);
  await assert.rejects(store.place('c1', [{ productId: ids[0], quantity: 1 }, { productId: ids[1]!, quantity: 1 }]), /Not enough stock for S-1/);
  await assert.rejects(store.place('c1', [{ productId: ids[0], quantity: 1 }, { productId: 'nope', quantity: 1 }]), { code: 'NOT_FOUND' });
  assert.deepEqual(await stock(), [5, 0]);
  assert.equal(await orders.countDocuments(), 0);
});
test('20 buyers compete for 5 items: exactly 5 succeed', async () => {
  const { store, orders, ids, stock } = await setup([5]);
  const results = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => store.place(`c${i}`, [{ productId: ids[0], quantity: 1 }])));
  const failed = results.filter((r) => r.status === 'rejected');
  assert.equal(results.length - failed.length, 5);
  assert.ok(failed.every((r) => /Not enough stock/.test(String((r as PromiseRejectedResult).reason))));
  assert.deepEqual(await stock(), [0]);
  assert.equal(await orders.countDocuments(), 5);
});
test('cancelling concurrently returns the stock once', async () => {
  const { store, ids, stock } = await setup([5]);
  const order = await store.place('c1', [{ productId: ids[0], quantity: 3 }]);
  const results = await Promise.allSettled(Array.from({ length: 5 }, () => store.cancel(order._id)));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.deepEqual(await stock(), [5]);
});
test('bad input is refused before touching the database', async () => {
  const { store, ids } = await setup([5]);
  for (const lines of [[], [{ productId: ids[0], quantity: -1 }], [{ productId: ids[0], quantity: 1 }, { productId: ids[0], quantity: 1 }]]) {
    await assert.rejects(store.place('c1', lines), { code: 'VALIDATION' });
  }
});
