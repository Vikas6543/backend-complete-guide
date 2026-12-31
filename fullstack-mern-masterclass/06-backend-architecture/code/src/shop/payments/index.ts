import type { EventBus } from '../shared/events.ts';
import { PaymentDeclined, type PaymentMethod } from './methods.ts';

export { cashOnDelivery, createCardPayments, type PaymentMethod, type ProviderSdk } from './methods.ts';
export interface PaymentsModule { methods(): string[] }

export function createPaymentsModule({ methods, events }: { methods: readonly PaymentMethod[]; events: EventBus }): PaymentsModule {
  const byName = new Map(methods.map((m) => [m.name, m]));
  const started = new Set<string>();
  events.subscribe('order.placed', 'payments', async ({ orderId, totalPaise, method }) => {
    // A repeated event must not charge twice. In a database: a unique index on orderId.
    if (started.has(orderId)) return;
    started.add(orderId);
    const strategy = byName.get(method);
    if (!strategy) return events.publish('payment.failed', { orderId, reason: `Unknown payment method: ${method}` });
    let paymentId: string;
    try {
      ({ paymentId } = await strategy.charge(orderId, totalPaise + strategy.feePaise(totalPaise)));
    } catch (error) {
      // After a timeout we would not know whether money moved. Module 9 covers that.
      if (!(error instanceof PaymentDeclined)) throw error;
      return events.publish('payment.failed', { orderId, reason: error.message });
    }
    await events.publish('payment.succeeded', { orderId, paymentId });
  });
  return { methods: () => [...byName.keys()] };
}
