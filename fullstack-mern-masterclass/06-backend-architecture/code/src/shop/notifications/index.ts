import type { EventBus } from '../shared/events.ts';

export type Notify = (customerId: string, message: string) => Promise<void>;

/** Listens only. No other module knows that it exists. */
export function createNotificationsModule({ events, notify }: { events: EventBus; notify: Notify }): void {
  events.subscribe('order.confirmed', 'notifications', ({ customerId, orderId }) => notify(customerId, `Order ${orderId} is confirmed`));
  events.subscribe('order.cancelled', 'notifications', ({ customerId, orderId, reason }) => notify(customerId, `Order ${orderId} was cancelled: ${reason}`));
}
