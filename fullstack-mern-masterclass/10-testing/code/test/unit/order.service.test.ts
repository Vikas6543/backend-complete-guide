import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaymentGateway } from '../../src/orders/order.ts';
import { CANCEL_WINDOW_MS, OrderService } from '../../src/orders/order.service.ts';
import { aCoupon, anOrder, NOON } from '../support/builders.ts';
import { fakeCatalog, FakeOrders } from '../support/fakes.ts';

describe('OrderService', () => {
  let orders: FakeOrders;
  let now: Date;
  const charge = vi.fn<PaymentGateway['charge']>();
  const create = () => {
    let id = 0;
    return new OrderService({ orders, catalog: fakeCatalog({ kb: 60_000 }, aCoupon()), payments: { charge }, newId: () => `o${++id}`, now: () => now });
  };
  const oneKeyboard = { userId: 'asha', lines: [{ productId: 'kb', quantity: 1 }] };

  beforeEach(() => {
    orders = new FakeOrders();
    now = NOON;
    charge.mockReset();
    charge.mockResolvedValue('paid');
  });

  it('charges the calculated price and stores a paid order', async () => {
    const order = await create().place({ ...oneKeyboard, couponCode: 'NEW10' });
    expect(order).toMatchObject({ id: 'o1', status: 'paid', price: { discountPaise: 6_000, totalPaise: 54_000 } });
    expect(await orders.find('o1')).toEqual(order);
    // Worth a mock: the call to the payment provider IS the result that matters.
    expect(charge).toHaveBeenCalledTimes(1);
    expect(charge).toHaveBeenCalledWith({ orderId: 'o1', amountPaise: 54_000 });
  });
  it('stores the order before charging', async () => {
    charge.mockImplementation(async ({ orderId }) => {
      expect((await orders.find(orderId))?.status).toBe('pending');
      return 'paid';
    });
    await create().place(oneKeyboard);
    expect(charge).toHaveBeenCalledTimes(1); // otherwise the check above might never have run
  });
  it('keeps a declined order as failed, and gives the coupon back', async () => {
    charge.mockResolvedValueOnce('declined');
    const service = create();
    await expect(service.place({ ...oneKeyboard, couponCode: 'NEW10' })).rejects.toMatchObject({ code: 'PAYMENT_DECLINED' });
    expect((await orders.find('o1'))?.status).toBe('payment-failed');
    await expect(service.place({ ...oneKeyboard, couponCode: 'NEW10' })).resolves.toMatchObject({ status: 'paid' });
  });
  it.each([
    ['an unknown product', { lines: [{ productId: 'nope', quantity: 1 }] }, 'UNKNOWN_PRODUCT'],
    ['an unknown coupon', { couponCode: 'FREE' }, 'COUPON_INVALID'],
  ])('refuses %s without charging', async (_name, change, code) => {
    await expect(create().place({ ...oneKeyboard, ...change })).rejects.toMatchObject({ code });
    expect(charge).not.toHaveBeenCalled();
  });
  it('refuses an expired coupon and a second use', async () => {
    const service = create();
    await service.place({ ...oneKeyboard, couponCode: 'NEW10' });
    await expect(service.place({ ...oneKeyboard, couponCode: 'NEW10' })).rejects.toMatchObject({ code: 'COUPON_USED' });
    now = new Date('2026-03-01T00:00:00Z');
    await expect(service.place({ ...oneKeyboard, userId: 'ravi', couponCode: 'NEW10' })).rejects.toMatchObject({ code: 'COUPON_INVALID' });
  });
  it('shows an order only to its owner', async () => {
    await orders.insert(anOrder({ userId: 'asha' }));
    await expect(create().get('asha', 'o1')).resolves.toMatchObject({ id: 'o1' });
    await expect(create().get('ravi', 'o1')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(create().cancel('ravi', 'o1')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it.each([
    ['at the last moment', CANCEL_WINDOW_MS, 'cancelled'],
    ['one millisecond later', CANCEL_WINDOW_MS + 1, 'paid'],
  ])('cancelling %s', async (_name, age, expected) => {
    await orders.insert(anOrder({ createdAt: NOON }));
    now = new Date(NOON.getTime() + age);
    await create().cancel('asha', 'o1').catch(() => {});
    expect((await orders.find('o1'))?.status).toBe(expected);
  });
});
