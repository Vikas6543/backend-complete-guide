export class TooBusyError extends Error {}

/**
 * Limits parallel calls to one service, like the separate compartments of a
 * ship. If the SMS provider is slow, it fills only its own compartment.
 */
export class Bulkhead {
  readonly #maxActive: number;
  readonly #maxWaiting: number;
  readonly #waiting: (() => void)[] = [];
  #active = 0;
  constructor(maxActive: number, maxWaiting: number) { this.#maxActive = maxActive; this.#maxWaiting = maxWaiting; }

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.#active < this.#maxActive) this.#active++;
    else {
      if (this.#waiting.length >= this.#maxWaiting) throw new TooBusyError('Too many calls are waiting');
      await new Promise<void>((resolve) => this.#waiting.push(resolve)); // we take over the place of the one who finishes
    }
    try { return await work(); } finally {
      const next = this.#waiting.shift();
      if (next) next(); else this.#active--;
    }
  }
}
