import { DomainError } from '../../shared/domain-error.ts';
import type { Publisher } from '../../shared/events.ts';
import { Order } from '../domain/order.ts';
import type { OrderRepository, PriceList, StockReserver } from './ports.ts';

export interface OrderDeps { orders: OrderRepository; prices: PriceList; stock: StockReserver; events: Publisher; newId: () => string }
export interface PlaceOrder { customerId: string; method: string; lines: readonly { productId: string; quantity: number }[] }

/** Application layer: the order of steps. Rules live in Order, details behind ports. */
export class OrderService {
  readonly #d: OrderDeps;
  constructor(deps: OrderDeps) { this.#d = deps; }

  async place(command: PlaceOrder): Promise<{ orderId: string; totalPaise: number }> {
    const products = await this.#d.prices.getProducts(command.lines.map((l) => l.productId));
    const order = Order.place({
      id: this.#d.newId(),
      customerId: command.customerId,
      lines: command.lines.map((l, i) => {
        const { name, pricePaise } = products[i]!;
        return { productId: l.productId, quantity: l.quantity, name, pricePaise };
      }),
    });
    await this.#d.stock.reserve(order.id, command.lines);
    try {
      await this.#d.orders.insert(order);
    } catch (error) {
      await this.#d.stock.release(order.id); // compensate: there is no shared transaction
      throw error;
    }
    await this.#d.events.publish('order.placed', { orderId: order.id, customerId: order.customerId, totalPaise: order.totalPaise, method: command.method });
    return { orderId: order.id, totalPaise: order.totalPaise };
  }
  async confirm(orderId: string): Promise<void> {
    const order = await this.#change(orderId, (o) => o.confirm());
    if (order) await this.#d.events.publish('order.confirmed', { orderId, customerId: order.customerId });
  }
  async cancel(orderId: string, reason: string): Promise<void> {
    const order = await this.#change(orderId, (o) => o.cancel(reason));
    if (order) await this.#d.events.publish('order.cancelled', { orderId, customerId: order.customerId, reason });
  }
  async get(orderId: string) {
    const order = await this.#d.orders.findById(orderId);
    if (!order) throw new DomainError('NOT_FOUND', `Order ${orderId} does not exist`);
    return { ...order.toData(), totalPaise: order.totalPaise };
  }

  /** Returns null if the order already has the wanted status: events can arrive twice. */
  async #change(orderId: string, change: (order: Order) => Order): Promise<Order | null> {
    const current = await this.#d.orders.findById(orderId);
    if (!current) throw new DomainError('NOT_FOUND', `Order ${orderId} does not exist`);
    let next: Order;
    try {
      next = change(current);
    } catch (error) {
      const wanted = change(Order.restore({ ...current.toData(), status: 'pending' })).status;
      if (current.status === wanted) return null;
      throw error;
    }
    if (!(await this.#d.orders.updateIfStatus(next, current.status))) throw new DomainError('CONFLICT', 'The order was changed by someone else');
    return next;
  }
}
