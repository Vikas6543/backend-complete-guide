import type { Coupon, Price } from '../pricing/price.ts';

export type OrderStatus = 'pending' | 'paid' | 'payment-failed' | 'cancelled';
export interface Order {
  id: string;
  userId: string;
  lines: { productId: string; quantity: number; pricePaise: number }[];
  couponCode: string | null;
  price: Price;
  status: OrderStatus;
  createdAt: Date;
}
export type OrderErrorCode = 'NOT_FOUND' | 'UNKNOWN_PRODUCT' | 'COUPON_INVALID' | 'COUPON_USED' | 'PAYMENT_DECLINED' | 'TOO_LATE';
export class OrderError extends Error {
  readonly code: OrderErrorCode;
  constructor(code: OrderErrorCode) {
    super(code);
    this.code = code;
  }
}

// What the service needs from outside. Each one can be replaced in a test.
export interface OrderRepository {
  insert(order: Order): Promise<void>;
  find(id: string): Promise<Order | null>;
  /** False if the order did not have the status `from` any more. */
  changeStatus(id: string, from: OrderStatus, to: OrderStatus): Promise<boolean>;
  /** False if this user has used the coupon before. */
  useCoupon(code: string, userId: string): Promise<boolean>;
  releaseCoupon(code: string, userId: string): Promise<void>;
}
export interface Catalog {
  prices(productIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  coupon(code: string): Promise<Coupon | null>;
}
export interface PaymentGateway {
  charge(input: { orderId: string; amountPaise: number }): Promise<'paid' | 'declined'>;
}
