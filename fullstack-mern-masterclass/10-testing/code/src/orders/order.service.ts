import { checkCoupon, priceCart } from '../pricing/price.ts';
import { OrderError, type Catalog, type Order, type OrderRepository, type PaymentGateway } from './order.ts';

export const CANCEL_WINDOW_MS = 30 * 60_000;

export interface OrderDeps {
  orders: OrderRepository;
  catalog: Catalog;
  payments: PaymentGateway;
  newId: () => string;
  now: () => Date;
}
export interface PlaceOrder {
  userId: string;
  lines: readonly { productId: string; quantity: number }[];
  couponCode?: string | undefined;
}

export class OrderService {
  readonly #d: OrderDeps;
  constructor(deps: OrderDeps) {
    this.#d = deps;
  }

  async place({ userId, lines, couponCode }: PlaceOrder): Promise<Order> {
    const { orders, catalog, payments } = this.#d;
    const prices = await catalog.prices(lines.map((l) => l.productId));
    const priced = lines.map((l) => {
      const pricePaise = prices.get(l.productId);
      if (pricePaise === undefined) throw new OrderError('UNKNOWN_PRODUCT');
      return { productId: l.productId, quantity: l.quantity, pricePaise };
    });

    const coupon = couponCode === undefined ? null : await catalog.coupon(couponCode);
    if (couponCode !== undefined && !coupon) throw new OrderError('COUPON_INVALID');
    const now = this.#d.now();
    if (coupon && checkCoupon(coupon, priceCart(priced, null).subtotalPaise, now)) throw new OrderError('COUPON_INVALID');
    if (coupon && !(await orders.useCoupon(coupon.code, userId))) throw new OrderError('COUPON_USED');

    const order: Order = {
      id: this.#d.newId(),
      userId,
      lines: priced,
      couponCode: coupon?.code ?? null,
      price: priceCart(priced, coupon),
      status: 'pending',
      createdAt: now,
    };
    await orders.insert(order); // before the payment, so that a charge without an order cannot exist
    if ((await payments.charge({ orderId: order.id, amountPaise: order.price.totalPaise })) === 'declined') {
      await orders.changeStatus(order.id, 'pending', 'payment-failed');
      if (coupon) await orders.releaseCoupon(coupon.code, userId);
      throw new OrderError('PAYMENT_DECLINED');
    }
    await orders.changeStatus(order.id, 'pending', 'paid');
    return { ...order, status: 'paid' };
  }

  async get(userId: string, id: string): Promise<Order> {
    const order = await this.#d.orders.find(id);
    if (!order || order.userId !== userId) throw new OrderError('NOT_FOUND'); // the same answer for both
    return order;
  }

  async cancel(userId: string, id: string): Promise<void> {
    const order = await this.get(userId, id);
    const age = this.#d.now().getTime() - order.createdAt.getTime();
    if (age > CANCEL_WINDOW_MS) throw new OrderError('TOO_LATE');
    if (!(await this.#d.orders.changeStatus(id, 'paid', 'cancelled'))) throw new OrderError('TOO_LATE');
  }
}
