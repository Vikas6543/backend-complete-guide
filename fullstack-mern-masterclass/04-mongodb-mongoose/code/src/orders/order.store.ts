import { randomUUID } from 'node:crypto';
import type { ClientSession, Connection, Model } from 'mongoose';
import { AppError } from '../http/errors.ts';
import type { ProductDoc } from '../products/product.model.ts';
import type { OrderDoc, OrderItem } from './order.model.ts';

export interface OrderLine { productId: string; quantity: number }

export class OrderStore {
  readonly #db: Connection;
  readonly #products: Model<ProductDoc>;
  readonly #orders: Model<OrderDoc>;
  constructor(db: Connection, products: Model<ProductDoc>, orders: Model<OrderDoc>) {
    this.#db = db;
    this.#products = products;
    this.#orders = orders;
  }

  /** All stock changes and the order are saved together, or none of them. */
  async place(customerId: string, lines: readonly OrderLine[]): Promise<OrderDoc> {
    if (lines.length === 0) throw new AppError('VALIDATION', 'An order needs at least one item');
    if (lines.some((l) => !Number.isInteger(l.quantity) || l.quantity < 1)) throw new AppError('VALIDATION', 'Quantity must be a positive integer');
    if (new Set(lines.map((l) => l.productId)).size !== lines.length) throw new AppError('VALIDATION', 'List each product once');
    const id = randomUUID();

    return this.#transaction(async (session) => {
      // This callback can run more than once, so it must not have outside
      // effects such as sending email, or keep state between attempts.
      const items: OrderItem[] = [];
      for (const { productId, quantity } of lines) {
        // The check and the change are one atomic step: stock cannot go below 0.
        const product = await this.#products.findOneAndUpdate(
          { _id: productId, stock: { $gte: quantity } },
          { $inc: { stock: -quantity } },
          { session, returnDocument: 'after' },
        ).lean<ProductDoc>();
        if (!product) {
          const found = await this.#products.findById(productId).session(session).lean<ProductDoc>();
          throw found
            ? new AppError('CONFLICT', `Not enough stock for ${found.sku}`)
            : new AppError('NOT_FOUND', `Product ${productId} does not exist`);
        }
        items.push({ productId, sku: product.sku, name: product.name, pricePaise: product.pricePaise, quantity });
      }
      const totalPaise = items.reduce((sum, i) => sum + i.pricePaise * i.quantity, 0);
      const [order] = await this.#orders.create([{ _id: id, customerId, status: 'pending', items, totalPaise }], { session });
      return order!.toObject();
    });
  }

  /** Cancelling twice must not return the stock twice. */
  async cancel(orderId: string): Promise<OrderDoc> {
    return this.#transaction(async (session) => {
      // The status in the filter is what makes this safe: only one caller can match it.
      const order = await this.#orders.findOneAndUpdate(
        { _id: orderId, status: 'pending' }, { $set: { status: 'cancelled' } }, { session, returnDocument: 'after' },
      ).lean<OrderDoc>();
      if (!order) {
        const found = await this.#orders.findById(orderId).session(session).lean<OrderDoc>();
        throw found
          ? new AppError('CONFLICT', `An order that is ${found.status} cannot be cancelled`)
          : new AppError('NOT_FOUND', `Order ${orderId} does not exist`);
      }
      await this.#products.bulkWrite(order.items.map((i) => ({
        updateOne: { filter: { _id: i.productId }, update: { $inc: { stock: i.quantity } } },
      })), { session });
      return order;
    });
  }

  async #transaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    const session = await this.#db.startSession();
    try {
      // Retries the callback on temporary errors such as write conflicts.
      return await session.withTransaction(() => work(session), { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    } finally {
      await session.endSession();
    }
  }
}
