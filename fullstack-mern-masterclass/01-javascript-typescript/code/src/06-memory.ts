// npm run ex -- --expose-gc src/06-memory.ts
const gc = globalThis.gc;
if (!gc) throw new Error('Run with --expose-gc');

const heapMb = () => {
  gc();
  return process.memoryUsage().heapUsed / 1024 / 1024;
};

interface Session { id: number; payload: number[] }
const makeSession = (id: number): Session => ({ id, payload: new Array<number>(1_000).fill(id) });

// Leak: a module-level Map with no eviction.
const leaky = new Map<number, Session>();
// Fix: bounded, least-recently-used eviction. Map iterates in insertion order.
export class LruCache<K, V> {
  readonly #max: number;
  readonly #items = new Map<K, V>();
  constructor(max: number) {
    if (max < 1) throw new RangeError('max must be at least 1');
    this.#max = max;
  }
  get size() { return this.#items.size; }
  get(key: K): V | undefined {
    if (!this.#items.has(key)) return undefined;
    const value = this.#items.get(key) as V;
    this.#items.delete(key);
    this.#items.set(key, value); // move to the "recent" end
    return value;
  }
  set(key: K, value: V): void {
    this.#items.delete(key);
    this.#items.set(key, value);
    if (this.#items.size > this.#max) this.#items.delete(this.#items.keys().next().value as K);
  }
}
const bounded = new LruCache<number, Session>(100);

const start = heapMb();
for (let i = 0; i < 5_000; i++) leaky.set(i, makeSession(i));
console.log(`unbounded Map: +${(heapMb() - start).toFixed(0)}MB for ${leaky.size} entries`);
leaky.clear();

const start2 = heapMb();
for (let i = 0; i < 5_000; i++) bounded.set(i, makeSession(i));
console.log(`LRU cache:     +${(heapMb() - start2).toFixed(0)}MB for ${bounded.size} entries`);

// Buffers live outside the V8 heap, so heapUsed alone can hide a leak.
const before = process.memoryUsage();
const big = Buffer.alloc(50 * 1024 * 1024);
const after = process.memoryUsage();
console.log(`50MB buffer: heapUsed +${((after.heapUsed - before.heapUsed) / 1048576).toFixed(0)}MB, external +${((after.external - before.external) / 1048576).toFixed(0)}MB (${big.length} bytes)`);
