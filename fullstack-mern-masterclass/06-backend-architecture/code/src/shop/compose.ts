import { createCatalogModule, type CatalogProduct } from './catalog/index.ts';
import { createInventoryModule } from './inventory/index.ts';
import { createNotificationsModule, type Notify } from './notifications/index.ts';
import { createOrdersModule, InMemoryOrderRepository, type OrderRepository } from './orders/index.ts';
import { cashOnDelivery, createCardPayments, createPaymentsModule, type ProviderSdk } from './payments/index.ts';
import { EventBus, type OnHandlerError } from './shared/events.ts';

export interface ShopOptions {
  products: readonly CatalogProduct[]; stock: Readonly<Record<string, number>>; sdk: ProviderSdk; notify: Notify;
  newId: () => string; onHandlerError: OnHandlerError; orders?: OrderRepository;
}
/**
 * Composition root: the one place that knows the concrete classes and connects
 * them. This is dependency injection. It needs no framework.
 */
export function createShop(options: ShopOptions) {
  const events = new EventBus(options.onHandlerError);
  const catalog = createCatalogModule(options.products);
  const inventory = createInventoryModule({ stock: options.stock, events });
  const orders = createOrdersModule({ orders: options.orders ?? new InMemoryOrderRepository(), prices: catalog, stock: inventory, events, newId: options.newId });
  const payments = createPaymentsModule({ methods: [cashOnDelivery, createCardPayments(options.sdk)], events });
  createNotificationsModule({ events, notify: options.notify });
  return { events, catalog, inventory, orders, payments };
}
