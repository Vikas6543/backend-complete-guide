import { DomainError } from '../../shared/domain-error.ts';
import type { OrderRepository } from '../application/ports.ts';
import { Order, type OrderData, type OrderStatus } from '../domain/order.ts';

/** For tests and demos. It must behave exactly like the MongoDB version. */
export class InMemoryOrderRepository implements OrderRepository {
  readonly #rows = new Map<string, OrderData>();
  async findById(id: string): Promise<Order | null> {
    const row = this.#rows.get(id);
    return row ? Order.restore(structuredClone(row)) : null;
  }
  async insert(order: Order): Promise<void> {
    if (this.#rows.has(order.id)) throw new DomainError('CONFLICT', `Order ${order.id} already exists`);
    this.#rows.set(order.id, order.toData());
  }
  async updateIfStatus(order: Order, from: OrderStatus): Promise<boolean> {
    if (this.#rows.get(order.id)?.status !== from) return false;
    this.#rows.set(order.id, order.toData());
    return true;
  }
}
