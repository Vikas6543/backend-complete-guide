export class CircuitOpenError extends Error {}
export type BreakerState = 'closed' | 'open' | 'half-open';
export interface BreakerOptions {
  /** Look at this many latest calls. */
  window: number;
  /** Open at this share of failures, for example 0.5. */
  threshold: number;
  openMs: number;
  /** A "404" is a good answer from a healthy service. Count only real trouble. */
  isFailure: (error: unknown) => boolean;
  onChange?: (state: BreakerState) => void;
  now?: () => number;
}

/** Like the fuse at home: after too many failures it stops calling for a while. */
export class CircuitBreaker {
  readonly #o: BreakerOptions;
  readonly #now: () => number;
  #state: BreakerState = 'closed';
  #results: boolean[] = [];
  #openedAt = 0;
  #generation = 0;
  constructor(options: BreakerOptions) { this.#o = options; this.#now = options.now ?? Date.now; }
  get state(): BreakerState { return this.#state; }

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.#state === 'open' && this.#now() - this.#openedAt >= this.#o.openMs) this.#change('half-open');
    else if (this.#state !== 'closed') throw new CircuitOpenError('Not called: the service had too many failures'); // open, or a trial call is running
    const generation = this.#generation;
    try {
      const result = await work();
      this.#record(generation, true);
      return result;
    } catch (error) {
      this.#record(generation, !this.#o.isFailure(error));
      throw error;
    }
  }
  #record(generation: number, ok: boolean): void {
    if (generation !== this.#generation) return; // this call began before the last change
    if (this.#state === 'half-open') return this.#change(ok ? 'closed' : 'open');
    this.#results.push(ok);
    if (this.#results.length > this.#o.window) this.#results.shift();
    const failures = this.#results.filter((r) => !r).length;
    if (this.#results.length === this.#o.window && failures / this.#o.window >= this.#o.threshold) this.#change('open');
  }
  #change(state: BreakerState): void {
    this.#state = state;
    this.#generation++;
    this.#results = [];
    if (state === 'open') this.#openedAt = this.#now();
    this.#o.onChange?.(state);
  }
}
