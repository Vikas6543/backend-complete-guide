/** Facts that modules tell each other. Past tense: they have already happened. */
export interface ShopEvents {
  'order.placed': { orderId: string; customerId: string; totalPaise: number; method: string };
  'order.confirmed': { orderId: string; customerId: string };
  'order.cancelled': { orderId: string; customerId: string; reason: string };
  'payment.succeeded': { orderId: string; paymentId: string };
  'payment.failed': { orderId: string; reason: string };
}
export type EventName = keyof ShopEvents;
export interface Publisher { publish<E extends EventName>(name: E, payload: ShopEvents[E]): Promise<void> }

type Handler<E extends EventName> = (payload: ShopEvents[E]) => Promise<void>;
export type OnHandlerError = (event: EventName, subscriber: string, error: unknown) => void;

/**
 * The observer pattern. In memory, so events are lost if the process stops.
 * messaging/outbox.ts shows how to make them reliable.
 */
export class EventBus implements Publisher {
  readonly #handlers = new Map<EventName, { subscriber: string; handle: Handler<never> }[]>();
  readonly #onError: OnHandlerError;
  constructor(onError: OnHandlerError) { this.#onError = onError; }

  subscribe<E extends EventName>(name: E, subscriber: string, handle: Handler<E>): void {
    const list = this.#handlers.get(name) ?? [];
    list.push({ subscriber, handle: handle as Handler<never> });
    this.#handlers.set(name, list);
  }
  /** One failing subscriber must not affect the publisher or the others. */
  async publish<E extends EventName>(name: E, payload: ShopEvents[E]): Promise<void> {
    await Promise.all((this.#handlers.get(name) ?? []).map(async ({ subscriber, handle }) => {
      try { await (handle as Handler<E>)(payload); } catch (error) { this.#onError(name, subscriber, error); }
    }));
  }
}
