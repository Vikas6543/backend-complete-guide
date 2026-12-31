/**
 * Collects single look-ups of the same moment into one query. Create one PER
 * REQUEST: it remembers results, which must not reach other users.
 * The npm package "dataloader" does the same.
 */
export class BatchLoader<K, V> {
  readonly #load: (keys: readonly K[]) => Promise<ReadonlyMap<K, V>>;
  readonly #known = new Map<K, Promise<V | null>>();
  #waiting: { key: K; resolve: (value: V | null) => void; reject: (error: unknown) => void }[] = [];
  constructor(load: (keys: readonly K[]) => Promise<ReadonlyMap<K, V>>) { this.#load = load; }

  get(key: K): Promise<V | null> {
    const known = this.#known.get(key);
    if (known) return known;
    const result = new Promise<V | null>((resolve, reject) => {
      if (this.#waiting.length === 0) setImmediate(() => void this.#run());
      this.#waiting.push({ key, resolve, reject });
    });
    this.#known.set(key, result);
    return result;
  }
  async #run(): Promise<void> {
    const batch = this.#waiting;
    this.#waiting = [];
    try {
      const values = await this.#load(batch.map((w) => w.key));
      for (const { key, resolve } of batch) resolve(values.get(key) ?? null);
    } catch (error) {
      for (const { key, reject } of batch) { this.#known.delete(key); reject(error); }
    }
  }
}
