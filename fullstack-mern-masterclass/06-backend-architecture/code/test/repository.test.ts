import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { MongoClient } from 'mongodb';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createShop } from '../src/shop/compose.ts';
import { Order } from '../src/shop/orders/domain/order.ts';
import { InMemoryOrderRepository, MongoOrderRepository, type OrderRepository } from '../src/shop/orders/index.ts';

let server: MongoMemoryReplSet, client: MongoClient;
before(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  client = await new MongoClient(server.getUri()).connect();
});
after(async () => { await client.close(); await server.stop(); });

const newOrder = () => Order.place({ id: 'o1', customerId: 'c1', lines: [{ productId: 'kb', name: 'Keyboard', pricePaise: 100, quantity: 2 }] });

// Contract test: the same checks for every implementation of the port.
const implementations: [string, () => OrderRepository][] = [
  ['in memory', () => new InMemoryOrderRepository()],
  ['MongoDB', () => new MongoOrderRepository(client.db('contract'))],
];
for (const [name, create] of implementations) {
  test(`order repository contract: ${name}`, async () => {
    const repository = create();
    assert.equal(await repository.findById('o1'), null);
    const order = newOrder();
    await repository.insert(order);
    assert.deepEqual((await repository.findById('o1'))?.toData(), order.toData());
    await assert.rejects(repository.insert(order), { code: 'CONFLICT' });

    // Two people act on the same pending order. Only one may win.
    const results = await Promise.all([repository.updateIfStatus(order.confirm(), 'pending'), repository.updateIfStatus(order.cancel('changed mind'), 'pending')]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.notEqual((await repository.findById('o1'))?.status, 'pending');
  });
}
test('the whole shop runs on MongoDB with one changed line', async () => {
  const shop = createShop({
    products: [{ id: 'kb', name: 'Keyboard', pricePaise: 100 }], stock: { kb: 1 },
    sdk: { createPayment: async () => ({ id: 'p', state: 'captured' }) }, notify: async () => {}, newId: () => 'o9',
    onHandlerError: (_event, _subscriber, error) => { throw error; },
    orders: new MongoOrderRepository(client.db('shop')),
  });
  await shop.orders.place({ customerId: 'c1', method: 'card', lines: [{ productId: 'kb', quantity: 1 }] });
  assert.equal((await client.db('shop').collection<{ _id: string; status: string }>('orders').findOne({ _id: 'o9' }))?.status, 'confirmed');
});
