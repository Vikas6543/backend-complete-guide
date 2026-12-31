import type { EventBus } from '../shared/events.ts';
import { OrderService, type OrderDeps } from './application/order.service.ts';

export type { PlaceOrder } from './application/order.service.ts';
export type { OrderRepository, PriceList, StockReserver } from './application/ports.ts';
export { InMemoryOrderRepository } from './infrastructure/in-memory-order.repository.ts';
export { MongoOrderRepository } from './infrastructure/mongo-order.repository.ts';
export type OrdersModule = Pick<OrderService, 'place' | 'get' | 'cancel'>;

/** The only file other modules may import. */
export function createOrdersModule({ events, ...deps }: Omit<OrderDeps, 'events'> & { events: EventBus }): OrdersModule {
  const service = new OrderService({ ...deps, events });
  events.subscribe('payment.succeeded', 'orders', ({ orderId }) => service.confirm(orderId));
  events.subscribe('payment.failed', 'orders', ({ orderId, reason }) => service.cancel(orderId, reason));
  return service;
}
