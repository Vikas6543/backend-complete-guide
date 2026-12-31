import { DomainError } from '../shared/domain-error.ts';
import type { EventBus } from '../shared/events.ts';

export interface StockLine { productId: string; quantity: number }
export interface InventoryModule {
  reserve(orderId: string, lines: readonly StockLine[]): Promise<void>;
  release(orderId: string): Promise<void>;
  available(productId: string): Promise<number>;
}
export function createInventoryModule({ stock, events }: { stock: Readonly<Record<string, number>>; events: EventBus }): InventoryModule {
  const available = new Map(Object.entries(stock));
  const reservations = new Map<string, readonly StockLine[]>();
  const inventory: InventoryModule = {
    async reserve(orderId, lines) {
      if (reservations.has(orderId)) return; // repeated call, same result
      const short = lines.find((l) => (available.get(l.productId) ?? 0) < l.quantity);
      if (short) throw new DomainError('OUT_OF_STOCK', `Not enough stock for ${short.productId}`);
      for (const l of lines) available.set(l.productId, (available.get(l.productId) ?? 0) - l.quantity);
      reservations.set(orderId, lines);
    },
    async release(orderId) {
      for (const l of reservations.get(orderId) ?? []) available.set(l.productId, (available.get(l.productId) ?? 0) + l.quantity);
      reservations.delete(orderId); // releasing twice adds nothing
    },
    async available(productId) { return available.get(productId) ?? 0; },
  };
  events.subscribe('order.cancelled', 'inventory', ({ orderId }) => inventory.release(orderId));
  return inventory;
}
