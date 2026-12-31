export interface TtlCacheOptions { ttlMs: number; maxEntries: number; now?: () => number }

/** TTL cache with single-flight loading and a size bound. */
export class TtlCache<V> {
  readonly #entries = new Map<string, { value: V; expiresAt: number }>();
  readonly #inFlight = new Map<string, Promise<V>>();
  readonly #options: Required<TtlCacheOptions>;

  constructor(options: TtlCacheOptions) {
    this.#options = { now: Date.now, ...options };
  }
  get size() { return this.#entries.size; }

  getOrLoad(key: string, load: () => Promise<V>): Promise<V> {
    const hit = this.#entries.get(key);
    if (hit && hit.expiresAt > this.#options.now()) return Promise.resolve(hit.value);
    const pending = this.#inFlight.get(key);
    if (pending) return pending;
    const promise = load()
      .then((value) => { this.#store(key, value); return value; })
      .finally(() => this.#inFlight.delete(key)); // failures are not cached
    this.#inFlight.set(key, promise);
    return promise;
  }
  #store(key: string, value: V) {
    this.#entries.delete(key);
    this.#entries.set(key, { value, expiresAt: this.#options.now() + this.#options.ttlMs });
    if (this.#entries.size > this.#options.maxEntries) {
      this.#entries.delete(this.#entries.keys().next().value as string); // oldest write
    }
  }
}
