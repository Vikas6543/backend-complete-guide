import { describe, expect, it } from 'vitest';
import { MongoOrderRepository } from '../../src/orders/mongo-orders.ts';
import type { OrderRepository } from '../../src/orders/order.ts';
import { anOrder } from '../support/builders.ts';
import { FakeOrders } from '../support/fakes.ts';
import { useMongo } from '../support/mongo.ts';

const mongo = useMongo();
const implementations: [string, () => Promise<OrderRepository>][] = [
  ['the fake', async () => new FakeOrders()],
  ['MongoDB', async () => { const r = new MongoOrderRepository(mongo.newDb()); await r.createIndexes(); return r; }],
];

// The same tests for both. Without them, unit tests could be green because the fake is wrong.
describe.each(implementations)('order repository: %s', (_name, create) => {
  it('returns what was stored, as an independent copy', async () => {
    const orders = await create();
    const order = anOrder();
    await orders.insert(order);
    const found = await orders.find('o1');
    expect(found).toEqual(order);
    found!.status = 'cancelled';
    expect((await orders.find('o1'))?.status).toBe('paid');
    expect(await orders.find('other')).toBeNull();
    await expect(orders.insert(order)).rejects.toThrow();
  });
  it('changes a status only from the expected one, so one of two wins', async () => {
    const orders = await create();
    await orders.insert(anOrder({ status: 'paid' }));
    const results = await Promise.all([orders.changeStatus('o1', 'paid', 'cancelled'), orders.changeStatus('o1', 'paid', 'cancelled')]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });
  it('lets a user use a coupon once, even with ten requests at the same time', async () => {
    const orders = await create();
    const results = await Promise.all(Array.from({ length: 10 }, () => orders.useCoupon('NEW10', 'asha')));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await orders.useCoupon('NEW10', 'ravi')).toBe(true);
    await orders.releaseCoupon('NEW10', 'asha');
    expect(await orders.useCoupon('NEW10', 'asha')).toBe(true);
  });
});
