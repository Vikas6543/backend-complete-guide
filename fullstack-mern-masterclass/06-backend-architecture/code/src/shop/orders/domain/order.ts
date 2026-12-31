import { DomainError } from '../../shared/domain-error.ts';

export type OrderStatus = 'pending' | 'confirmed' | 'cancelled';
export interface OrderLine { productId: string; name: string; pricePaise: number; quantity: number }
export interface OrderData { id: string; customerId: string; status: OrderStatus; lines: readonly OrderLine[]; cancelReason: string | null }

const NEXT: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: [],
  cancelled: [],
};

/**
 * Domain layer: rules only. No database, HTTP, clock or framework, so every
 * rule can be tested in microseconds. An invalid Order cannot exist.
 */
export class Order {
  readonly #data: OrderData;
  private constructor(data: OrderData) { this.#data = data; }

  static place(input: { id: string; customerId: string; lines: readonly OrderLine[] }): Order {
    const { lines } = input;
    if (lines.length === 0) throw new DomainError('INVALID', 'An order needs at least one line');
    if (new Set(lines.map((l) => l.productId)).size !== lines.length) throw new DomainError('INVALID', 'List each product once');
    if (lines.some((l) => !Number.isInteger(l.quantity) || l.quantity < 1)) throw new DomainError('INVALID', 'Quantity must be a positive integer');
    return new Order({ ...input, lines: lines.map((l) => ({ ...l })), status: 'pending', cancelReason: null });
  }
  /** For repositories: rebuild an order that was valid when it was saved. */
  static restore(data: OrderData): Order { return new Order(data); }

  get id() { return this.#data.id; }
  get status() { return this.#data.status; }
  get customerId() { return this.#data.customerId; }
  get totalPaise() { return this.#data.lines.reduce((sum, l) => sum + l.pricePaise * l.quantity, 0); }

  confirm(): Order { return this.#to('confirmed', null); }
  cancel(reason: string): Order { return this.#to('cancelled', reason); }
  toData(): OrderData { return structuredClone(this.#data); }

  #to(status: OrderStatus, cancelReason: string | null): Order {
    if (!NEXT[this.status].includes(status)) throw new DomainError('CONFLICT', `An order that is ${this.status} cannot become ${status}`);
    return new Order({ ...this.#data, status, cancelReason });
  }
}
