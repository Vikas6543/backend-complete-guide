import type { Order } from '../../src/orders/order.ts';
import type { Coupon } from '../../src/pricing/price.ts';

// Builders: a valid object with sensible values. A test names only what matters to it.
export const NOON = new Date('2026-01-05T12:00:00Z');

export const aCoupon = (over: Partial<Coupon> = {}): Coupon => ({
  code: 'NEW10', percent: 10, maxDiscountPaise: 20_000, minSubtotalPaise: 0, expiresAt: new Date('2026-02-01T00:00:00Z'), ...over,
});
export const anOrder = (over: Partial<Order> = {}): Order => ({
  id: 'o1', userId: 'asha', lines: [{ productId: 'kb', quantity: 1, pricePaise: 60_000 }], couponCode: null,
  price: { subtotalPaise: 60_000, discountPaise: 0, deliveryPaise: 0, totalPaise: 60_000 }, status: 'paid', createdAt: NOON, ...over,
});
