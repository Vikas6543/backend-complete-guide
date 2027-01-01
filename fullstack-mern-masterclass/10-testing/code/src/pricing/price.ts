export interface CartLine {
  pricePaise: number;
  quantity: number;
}
export interface Coupon {
  code: string;
  percent: number;
  maxDiscountPaise: number;
  minSubtotalPaise: number;
  /** The first moment at which it is no longer valid. */
  expiresAt: Date;
}
export interface Price {
  subtotalPaise: number;
  discountPaise: number;
  deliveryPaise: number;
  totalPaise: number;
}
export type CouponProblem = 'EXPIRED' | 'SUBTOTAL_TOO_LOW';

export const DELIVERY_PAISE = 4_900;
export const FREE_DELIVERY_FROM_PAISE = 50_000;

const sum = (numbers: readonly number[]) => numbers.reduce((a, b) => a + b, 0);

export function checkCoupon(coupon: Coupon, subtotalPaise: number, now: Date): CouponProblem | null {
  if (now >= coupon.expiresAt) return 'EXPIRED';
  if (subtotalPaise < coupon.minSubtotalPaise) return 'SUBTOTAL_TOO_LOW';
  return null;
}

/** Pure: the same input always gives the same result. That makes it easy to test. */
export function priceCart(lines: readonly CartLine[], coupon: Coupon | null): Price {
  const subtotalPaise = sum(lines.map((l) => l.pricePaise * l.quantity));
  // Rounded down: never promise more than the percentage.
  const discountPaise = coupon ? Math.min(Math.floor((subtotalPaise * coupon.percent) / 100), coupon.maxDiscountPaise) : 0;
  const afterDiscount = subtotalPaise - discountPaise;
  const deliveryPaise = afterDiscount >= FREE_DELIVERY_FROM_PAISE ? 0 : DELIVERY_PAISE;
  return { subtotalPaise, discountPaise, deliveryPaise, totalPaise: afterDiscount + deliveryPaise };
}

/**
 * Spreads a discount over the lines, needed for refunds of single items.
 * Rounding must not create or lose a paisa, so the rest goes to the lines
 * that lost most by rounding down. In a tie, the first line wins (sort is stable).
 */
export function splitDiscount(lineTotals: readonly number[], discountPaise: number): number[] {
  const total = sum(lineTotals);
  if (total === 0) return lineTotals.map(() => 0);
  const exact = lineTotals.map((t) => (t * discountPaise) / total);
  const shares = exact.map(Math.floor);
  const order = exact.map((value, index) => ({ index, lost: value - Math.floor(value) })).sort((a, b) => b.lost - a.lost);
  const missing = discountPaise - sum(shares);
  for (const { index } of order.slice(0, missing)) shares[index]! += 1;
  return shares;
}
