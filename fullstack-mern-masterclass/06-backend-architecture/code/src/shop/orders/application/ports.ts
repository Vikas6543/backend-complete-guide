import type { Order, OrderStatus } from '../domain/order.ts';

// Ports: what this module needs, in its own words. Other code adapts to them.
export interface OrderRepository {
  findById(id: string): Promise<Order | null>;
  insert(order: Order): Promise<void>;
  /** Saves only if the stored status is still `from`. Returns false otherwise. */
  updateIfStatus(order: Order, from: OrderStatus): Promise<boolean>;
}
export interface PriceList { getProducts(ids: readonly string[]): Promise<{ id: string; name: string; pricePaise: number }[]> }
export interface StockReserver {
  reserve(orderId: string, lines: readonly { productId: string; quantity: number }[]): Promise<void>;
  release(orderId: string): Promise<void>;
}
