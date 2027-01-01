import { MongoServerError, type Collection, type Db } from 'mongodb';
import type { Coupon } from '../pricing/price.ts';
import type { Catalog, Order, OrderRepository, OrderStatus } from './order.ts';

type OrderRow = Omit<Order, 'id'> & { _id: string };

export class MongoOrderRepository implements OrderRepository {
  readonly #orders: Collection<OrderRow>;
  readonly #used: Collection<{ code: string; userId: string }>;
  constructor(db: Db) {
    this.#orders = db.collection<OrderRow>('orders');
    this.#used = db.collection<{ code: string; userId: string }>('used_coupons');
  }
  async createIndexes(): Promise<void> {
    await this.#used.createIndex({ code: 1, userId: 1 }, { unique: true });
  }
  async insert({ id, ...order }: Order): Promise<void> {
    await this.#orders.insertOne({ _id: id, ...order });
  }
  async find(id: string): Promise<Order | null> {
    const row = await this.#orders.findOne({ _id: id });
    if (!row) return null;
    const { _id, ...order } = row;
    return { id: _id, ...order };
  }
  async changeStatus(id: string, from: OrderStatus, to: OrderStatus): Promise<boolean> {
    return (await this.#orders.updateOne({ _id: id, status: from }, { $set: { status: to } })).modifiedCount === 1;
  }
  async useCoupon(code: string, userId: string): Promise<boolean> {
    try {
      await this.#used.insertOne({ code, userId });
      return true;
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) return false;
      throw error;
    }
  }
  async releaseCoupon(code: string, userId: string): Promise<void> {
    await this.#used.deleteOne({ code, userId });
  }
}

export class MongoCatalog implements Catalog {
  readonly #products: Collection<{ _id: string; pricePaise: number }>;
  readonly #coupons: Collection<Omit<Coupon, 'code'> & { _id: string }>;
  constructor(db: Db) {
    this.#products = db.collection<{ _id: string; pricePaise: number }>('products');
    this.#coupons = db.collection<Omit<Coupon, 'code'> & { _id: string }>('coupons');
  }
  async prices(productIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    const found = await this.#products.find({ _id: { $in: [...productIds] } }).toArray();
    return new Map(found.map((p) => [p._id, p.pricePaise]));
  }
  async coupon(code: string): Promise<Coupon | null> {
    const row = await this.#coupons.findOne({ _id: code });
    if (!row) return null;
    const { _id, ...coupon } = row;
    return { code: _id, ...coupon };
  }
}
