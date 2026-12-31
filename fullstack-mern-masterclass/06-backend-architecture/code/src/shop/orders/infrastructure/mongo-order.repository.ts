import { MongoServerError, type Collection, type Db } from 'mongodb';
import { DomainError } from '../../shared/domain-error.ts';
import type { OrderRepository } from '../application/ports.ts';
import { Order, type OrderData, type OrderStatus } from '../domain/order.ts';

type OrderRow = Omit<OrderData, 'id'> & { _id: string };

/** The only place that knows how an order looks in MongoDB. */
export class MongoOrderRepository implements OrderRepository {
  readonly #orders: Collection<OrderRow>;
  constructor(db: Db) { this.#orders = db.collection<OrderRow>('orders'); }

  async findById(id: string): Promise<Order | null> {
    const row = await this.#orders.findOne({ _id: id });
    if (!row) return null;
    const { _id, ...rest } = row;
    return Order.restore({ id: _id, ...rest });
  }
  async insert(order: Order): Promise<void> {
    const { id, ...rest } = order.toData();
    try {
      await this.#orders.insertOne({ _id: id, ...rest });
    } catch (error) {
      // Database errors are translated here, so callers never see code 11000.
      if (error instanceof MongoServerError && error.code === 11000) throw new DomainError('CONFLICT', `Order ${id} already exists`);
      throw error;
    }
  }
  async updateIfStatus(order: Order, from: OrderStatus): Promise<boolean> {
    const { id, ...rest } = order.toData();
    const result = await this.#orders.updateOne({ _id: id, status: from }, { $set: rest });
    return result.matchedCount === 1;
  }
}
