import type { Catalog, Order, OrderRepository, OrderStatus } from '../../src/orders/order.ts';
import type { Coupon } from '../../src/pricing/price.ts';

/** A fake: it works, but keeps everything in memory. The contract test proves that it behaves like MongoDB. */
export class FakeOrders implements OrderRepository {
  readonly rows = new Map<string, Order>();
  readonly #used = new Set<string>();
  async insert(order: Order) {
    if (this.rows.has(order.id)) throw new Error('duplicate id');
    this.rows.set(order.id, structuredClone(order)); // a database would not share objects with us
  }
  async find(id: string) { return structuredClone(this.rows.get(id) ?? null); }
  async changeStatus(id: string, from: OrderStatus, to: OrderStatus) {
    const row = this.rows.get(id);
    if (row?.status !== from) return false;
    row.status = to;
    return true;
  }
  async useCoupon(code: string, userId: string) {
    const key = `${code}|${userId}`;
    if (this.#used.has(key)) return false;
    this.#used.add(key);
    return true;
  }
  async releaseCoupon(code: string, userId: string) { this.#used.delete(`${code}|${userId}`); }
}
export const fakeCatalog = (prices: Record<string, number>, ...coupons: Coupon[]): Catalog => ({
  async prices(ids) { return new Map(ids.filter((id) => id in prices).map((id) => [id, prices[id]!])); },
  async coupon(code) { return coupons.find((c) => c.code === code) ?? null; },
});
