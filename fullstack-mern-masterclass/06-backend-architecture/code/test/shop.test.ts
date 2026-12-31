import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createShop, type ShopOptions } from '../src/shop/compose.ts';
import { InMemoryOrderRepository } from '../src/shop/orders/index.ts';
import { Order } from '../src/shop/orders/domain/order.ts';

function setup(over: Partial<ShopOptions> = {}) {
  const messages: string[] = [];
  const errors: string[] = [];
  const charges: { amount: string; idempotency_key: string }[] = [];
  let n = 0;
  const shop = createShop({
    products: [{ id: 'kb', name: 'Keyboard', pricePaise: 10_005 }, { id: 'ms', name: 'Mouse', pricePaise: 60_000 }],
    stock: { kb: 3, ms: 1 },
    sdk: { async createPayment(o) { charges.push(o); return { id: 'pay_1', state: 'captured' }; } },
    notify: async (_c, m) => { messages.push(m); },
    newId: () => `o${++n}`,
    onHandlerError: (event, subscriber, error) => errors.push(`${event}/${subscriber}: ${(error as Error).message}`),
    ...over,
  });
  const place = (productId: string, quantity: number, method = 'card') => shop.orders.place({ customerId: 'c1', method, lines: [{ productId, quantity }] });
  return { shop, messages, errors, charges, place };
}
test('a paid order is confirmed; the adapter converts paise to rupees exactly', async () => {
  const { shop, messages, charges, place } = setup();
  const { orderId } = await place('kb', 1);
  assert.equal((await shop.orders.get(orderId)).status, 'confirmed');
  assert.deepEqual(charges, [{ amount: '100.05', currency: 'INR', idempotency_key: orderId }]);
  assert.deepEqual(messages, [`Order ${orderId} is confirmed`]);
  assert.equal(await shop.inventory.available('kb'), 2);
});
test('a declined payment cancels the order and returns the stock', async () => {
  const { shop, messages, place } = setup({ sdk: { createPayment: async () => ({ id: 'x', state: 'declined', error_description: 'No funds' }) } });
  const { orderId } = await place('kb', 2);
  const order = await shop.orders.get(orderId);
  assert.deepEqual([order.status, order.cancelReason], ['cancelled', 'No funds']);
  assert.equal(await shop.inventory.available('kb'), 3);
  assert.match(messages[0]!, /cancelled: No funds/);
});
test('repeated events change nothing', async () => {
  const { shop, messages, errors, charges, place } = setup();
  const { orderId } = await place('kb', 1);
  await shop.events.publish('order.placed', { orderId, customerId: 'c1', totalPaise: 10_005, method: 'card' });
  await shop.events.publish('payment.succeeded', { orderId, paymentId: 'pay_1' });
  assert.deepEqual([charges.length, messages.length, errors.length], [1, 1, 0]);
});
test('a late failure cannot cancel a confirmed order', async () => {
  const { shop, errors, place } = setup();
  const { orderId } = await place('kb', 1);
  await shop.events.publish('payment.failed', { orderId, reason: 'late' });
  assert.equal((await shop.orders.get(orderId)).status, 'confirmed');
  assert.match(errors[0]!, /payment.failed\/orders: .*confirmed cannot become cancelled/);
});
test('a broken subscriber does not break the order', async () => {
  const { shop, errors, place } = setup({ notify: async () => { throw new Error('mail server down'); } });
  const { orderId } = await place('kb', 1);
  assert.equal((await shop.orders.get(orderId)).status, 'confirmed');
  assert.deepEqual(errors, ['order.confirmed/notifications: mail server down']);
});
test('failed save gives the stock back; bad orders never reserve', async () => {
  class Broken extends InMemoryOrderRepository { override async insert(): Promise<void> { throw new Error('disk full'); } }
  const { shop, place } = setup({ orders: new Broken() });
  await assert.rejects(place('kb', 1), /disk full/);
  await assert.rejects(place('kb', 0), { code: 'INVALID' });
  await assert.rejects(place('kb', 9), { code: 'OUT_OF_STOCK' });
  await assert.rejects(place('nope', 1), { code: 'NOT_FOUND' });
  assert.equal(await shop.inventory.available('kb'), 3);
});
test('payment strategies: cash on delivery, and an unknown method', async () => {
  const { shop, place, charges } = setup();
  assert.equal((await shop.orders.get((await place('kb', 1, 'cod')).orderId)).status, 'confirmed');
  assert.equal((await shop.orders.get((await place('ms', 1, 'gold')).orderId)).status, 'cancelled');
  assert.equal(charges.length, 0);
  assert.equal(await shop.inventory.available('ms'), 1);
});
test('domain rules need no setup at all', () => {
  const line = { productId: 'a', name: 'A', pricePaise: 5, quantity: 2 };
  const order = Order.place({ id: '1', customerId: 'c', lines: [line] });
  assert.equal(order.totalPaise, 10);
  assert.throws(() => order.confirm().cancel('x'), { code: 'CONFLICT' });
  assert.throws(() => Order.place({ id: '1', customerId: 'c', lines: [line, line] }), { code: 'INVALID' });
});
