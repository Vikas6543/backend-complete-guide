import { describe, expect, it } from 'vitest';
import { checkCoupon, DELIVERY_PAISE, FREE_DELIVERY_FROM_PAISE, priceCart } from '../../src/pricing/price.ts';
import { aCoupon } from '../support/builders.ts';

describe('priceCart', () => {
  it('adds price times quantity, and delivery for a small cart', () => {
    const price = priceCart([{ pricePaise: 10_000, quantity: 2 }, { pricePaise: 5_000, quantity: 1 }], null);
    // Expected values are written out. Calculating them here would repeat the bug.
    expect(price).toEqual({ subtotalPaise: 25_000, discountPaise: 0, deliveryPaise: 4_900, totalPaise: 29_900 });
  });

  // The edges are where bugs live: just below, exactly at, just above.
  it.each([
    [FREE_DELIVERY_FROM_PAISE - 1, DELIVERY_PAISE],
    [FREE_DELIVERY_FROM_PAISE, 0],
    [FREE_DELIVERY_FROM_PAISE + 1, 0],
  ])('a cart of %i paise pays %i for delivery', (pricePaise, expected) => {
    expect(priceCart([{ pricePaise, quantity: 1 }], null).deliveryPaise).toBe(expected);
  });

  it('decides about free delivery after the discount', () => {
    expect(priceCart([{ pricePaise: 50_000, quantity: 1 }], aCoupon({ percent: 10 }))).toMatchObject({ discountPaise: 5_000, deliveryPaise: DELIVERY_PAISE, totalPaise: 49_900 });
  });
  it('limits the discount', () => {
    expect(priceCart([{ pricePaise: 1_000_000, quantity: 1 }], aCoupon({ percent: 50, maxDiscountPaise: 20_000 })).discountPaise).toBe(20_000);
  });
  it('rounds the discount down to whole paise', () => {
    expect(priceCart([{ pricePaise: 999, quantity: 1 }], aCoupon({ percent: 10 })).discountPaise).toBe(99);
  });
});

describe('checkCoupon', () => {
  const expiresAt = new Date('2026-02-01T00:00:00Z');
  it.each([
    ['one millisecond before the end', new Date(expiresAt.getTime() - 1), null],
    ['exactly at the end', expiresAt, 'EXPIRED'],
  ])('%s', (_name, now, expected) => {
    expect(checkCoupon(aCoupon({ expiresAt }), 1_000, now)).toBe(expected);
  });
  it.each([[999, 'SUBTOTAL_TOO_LOW'], [1_000, null]])('with a minimum of 1000, a cart of %i gives %s', (subtotal, expected) => {
    expect(checkCoupon(aCoupon({ minSubtotalPaise: 1_000 }), subtotal, new Date(0))).toBe(expected);
  });
});
