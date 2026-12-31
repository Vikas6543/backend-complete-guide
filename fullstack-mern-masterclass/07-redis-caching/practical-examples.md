# Module 7: practical examples

Run from the `code` folder. Each command starts and stops its own Redis.

| Command | Shows |
| --- | --- |
| `npm run ex src/examples/01-data-structures.ts` | Seven structures with typical uses |
| `npm run ex src/examples/02-round-trips.ts` | Why pipelines matter |
| `npm run ex src/examples/03-stampede.ts` | 200 database queries become one |
| `npm run ex src/examples/04-eviction.ts` | What happens when memory is full |
| `npm run demo` | An API with cache, limits and a worker |

## The demo

[demo.ts](code/src/demo.ts) starts Redis, MongoDB, an Express API and a BullMQ worker, then sends requests:

```text
40 requests at once -> 1 database query
price right after an update: 449900
email request answered with 202
worker: attempt 2, sent "Order o1 is confirmed" to asha@example.com
80 more requests at once: 200 x 19 , 429 x 61
```

- Line 1: the lease and the shared promise.
- Line 2: invalidation after the database update.
- Lines 3 and 4: the API answers at once, and the first, failing attempt is invisible to the customer.
- Line 5: the bucket of 60 was partly used, so most requests are refused. The exact numbers vary, because the bucket refills while the requests run.

## Reading guide

1. [cache.ts](code/src/cache/cache.ts). Start with the two scripts at the top. Then ask at each line: "what if Redis stops here?"
2. [cache.test.ts](code/test/cache.test.ts), especially "a value read before an update is not stored after it". It uses a *gate* to force the rare order of events, instead of hoping for it.
3. [app.ts](code/src/app.ts). How little of this is visible in the routes?
4. [lock.ts](code/src/locks/lock.ts), next to its four tests.
5. [order-emails.ts](code/src/jobs/order-emails.ts). Compare it with the queue from [Module 6](../06-backend-architecture/code/src/messaging/job-queue.ts).

## Looking into Redis

Use `redis-cli` (`memurai-cli` on Windows) with your own server:

```text
SCAN 0 MATCH products:* COUNT 100    find keys without blocking
TYPE key, TTL key, OBJECT ENCODING key
MEMORY USAGE key
SLOWLOG GET 10
INFO stats                           keyspace_hits, keyspace_misses, evicted_keys
INFO memory
```

`MONITOR` prints every command. It helps on your own computer, but slows a busy production server and shows private data.

## Adding the cache to your API from Module 4

Put it around the repository, so that neither routes nor services change. This sketch is not covered by the tests:

```ts
export class CachedProductRepository implements ProductRepository {
  readonly #inner: ProductRepository; readonly #cache: Cache;
  constructor(inner: ProductRepository, cache: Cache) { this.#inner = inner; this.#cache = cache; }

  findById(id: string) { return this.#cache.getOrLoad(id, () => this.#inner.findById(id)); }
  async update(id: string, change: ProductChange) {
    const product = await this.#inner.update(id, change);
    await this.#cache.invalidate(id);
    return product;
  }
}
```

This is the *proxy* (or decorator) pattern: same interface, extra behaviour. Remember that dates arrive as text after JSON.

[Next: exercises](exercises.md)
