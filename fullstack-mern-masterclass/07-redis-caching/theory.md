# Module 7 theory, part 1: Redis and caching

Lessons 1 to 8. [Part 2](theory-operations.md) covers Pub/Sub, locks, rate limits, sessions, BullMQ and running Redis.

A cache is a *copy*. Copies are easy to make and hard to keep correct. Most of this module is therefore not about making things fast, but about staying correct while being fast.

---

## Lesson 1: What Redis is

**In simple terms.** Redis is a program that keeps data in memory and answers over the network. Think of a very fast, shared `Map` that all your servers can use.

```mermaid
flowchart LR
  A1[API 1] & A2[API 2] & W[Worker] -->|TCP| R["Redis<br/>one thread runs commands<br/>data in memory"]
  R -.->|snapshot, log| D[(Disk)]
  R -.->|copy| R2[Replica]
```

**Why is it fast?** Data is in memory, commands are simple, and there is no query planner. A single thread executes commands one after another, so there are no locks inside. Newer versions use extra threads for network traffic, but commands still run one at a time.

**Two consequences**

1. **Every command is atomic.** `INCR` from 100 clients never loses a count. A Lua script is also executed without interruption.
2. **One slow command blocks everybody.** `KEYS *`, a `SMEMBERS` on a million members, or a long script stops all clients. Use `SCAN`, small collections and short scripts. `UNLINK` frees large keys in the background.

**The network costs more than Redis.** Reading 2,000 keys on one machine ([02-round-trips.ts](code/src/examples/02-round-trips.ts)):

```text
one after another                302.0 ms
pipeline                         8.4 ms
one MGET                         2.2 ms
```

Between two servers the difference is larger. A *pipeline* sends many commands without waiting for each answer. It is not a transaction.

**Names you will meet.** *Valkey* is an open-source fork, made after Redis changed its licence in 2024. It is compatible for everything in this course, and AWS offers it. *Memurai* is a compatible server for Windows.

**Which Node.js client?** `ioredis` and `redis` (node-redis) are both mature. The Redis project recommends node-redis for new work. BullMQ uses `ioredis`, so this module uses that for everything, to have one client instead of two.

**Common mistake.** Opening a connection per request. Create one per process and share it. Blocking commands and subscriptions need their own.

**Interview check.** Redis is single-threaded. Why is it still fast, and when does that hurt?

---

## Lesson 2: In-memory and key-value storage

**In simple terms.** In MongoDB you ask questions about the content: "all orders above ₹500". In a key-value store you must already know the key: "give me `product:kb-1`".

| | MongoDB | Redis |
| --- | --- | --- |
| Data lives | On disk, cached in memory | In memory, optionally saved to disk |
| Find by | Any indexed field | Key |
| Size limit | Disk | Memory, which is expensive |
| Typical answer time | About 1 to 10 ms | Below 1 ms, plus the network |
| Role | The truth | Copies, counters, short-lived state |

**A useful question for each piece of data: what happens if Redis restarts empty?**

| Data | Answer | So |
| --- | --- | --- |
| Product cache | Slower for a minute | Fine |
| Rate limits | Counters start again | Usually fine |
| Sessions | Everyone must log in again | Annoying: enable persistence |
| Jobs | Emails are never sent | Persistence, *and* an outbox in the database |
| Orders | Disaster | Never only in Redis |

**Designing keys.** `product:v2:kb-1` = type, version, ID. Agree on a prefix per feature. Never put unchecked user input into a key: a stranger could create millions of keys, or reach another feature's keys. [app.ts](code/src/app.ts) checks IDs with a strict pattern first.

**Interview check.** Would you use Redis as the only database? For what?

---

## Lesson 3: Data structures

Values are not only text. Choosing the right structure lets Redis do the work instead of moving the data to Node.js.

| Structure | Use it for | Key commands |
| --- | --- | --- |
| String | Cached JSON, counters, one-time codes | `SET … EX`, `GET`, `INCR` |
| Hash | One object with fields: a cart | `HSET`, `HINCRBY`, `HGETALL` |
| List | Latest N items, simple queues | `LPUSH`, `LTRIM`, `LRANGE` |
| Set | Unique members: who is online | `SADD`, `SISMEMBER`, `SCARD` |
| Sorted set | Rankings, "due at" schedules | `ZADD`, `ZINCRBY`, `ZRANGE` |
| Stream | Log of events, with groups of readers | `XADD`, `XREADGROUP`, `XACK` |
| HyperLogLog | "About how many different visitors?" | `PFADD`, `PFCOUNT` |
| Bitmap | Yes or no per user and day | `SETBIT`, `BITCOUNT` |
| Geo | "Shops within 5 km" | `GEOADD`, `GEOSEARCH` |

Recent versions also include JSON, search and vectors. Check whether your hosted service supports them.

Run [01-data-structures.ts](code/src/examples/01-data-structures.ts). The last line shows a real trade-off:

```text
hyperloglog: about 50044 of 50000 visitors, bytes: 14376 instead of 2786528
```

An error of 0.1% here (0.81% is typical), for about 0.5% of the memory.

**Why a list, trimmed on every write?** `LPUSH` then `LTRIM 0 2` keeps three items forever. A collection without a limit is a memory leak.

**Common mistakes**

- Storing an object as JSON, and then reading, changing and writing it from several servers: updates get lost. Use a hash with `HINCRBY`, or a script.
- Forgetting that everything comes back as text.
- One huge key, such as a set with ten million members. It is slow to delete and cannot be split over servers.

**Try it.** Build "top 10 products of today": one sorted set per day, which expires after a week.

**Interview check.** Design a leaderboard with one million players. How do you get a player's rank? *(`ZREVRANK`, logarithmic time.)*

---

## Lesson 4: TTL and eviction

**TTL (time to live)** is the lifetime of a key. Redis deletes it afterwards.

```ts
await redis.set('otp:asha', '482913', 'EX', 300); // value and lifetime in ONE command
```

`SET` followed by a separate `EXPIRE` is a classic bug: if the process stops in between, the key lives forever. The same applies to `INCR` followed by `EXPIRE`. Note also that a plain `SET` on an existing key *removes* its TTL, unless you add `KEEPTTL`.

**Which TTL?** Ask the business: "how long may a customer see an old value?"

| Data | Possible TTL |
| --- | --- |
| Stock on the product page | 5 to 30 s, and the real check happens when ordering |
| Product details, with invalidation | 5 to 60 min |
| Country list | A day |

**A TTL is the safety net** for every invalidation you forget. So every cache key gets one.

**Jitter.** If you fill 10,000 keys after a deployment, all with 60 minutes, then all expire together an hour later, and the database gets everything at once. [cache.ts](code/src/cache/cache.ts) varies each lifetime by ±10%.

**Eviction** is different: it happens when memory is *full* (`maxmemory`). From [04-eviction.ts](code/src/examples/04-eviction.ts), with a limit of 5 MB:

```text
noeviction: wrote 4259, still there 4260, popular key: yes, then: OOM command not allowed when used memory > 'maxmemory'.
allkeys-lfu: wrote 10000, still there 4248, popular key: yes
```

| Policy | Behaviour | For |
| --- | --- | --- |
| `noeviction` | Refuses writes | Jobs, sessions, locks |
| `allkeys-lru` | Removes what was not used *recently* | Caches |
| `allkeys-lfu` | Removes what is *rarely* used | Caches with clear favourites |
| `volatile-…` | Only keys with a TTL | Mixed use, not recommended |

**The most important operational rule of this module:** a cache *wants* eviction, and a job queue *must not* have it. The policy applies to the whole server, so use **two Redis instances**. BullMQ requires `noeviction`.

**Interview check.** Your Redis is full. What happens? *(It depends on the policy. Explain both cases.)*

---

## Lesson 5: Caching strategies

**First: do you need a cache?** A missing index is the more common reason for a slow page (Module 4). A cache in front of a bad query hides the problem until the cache is empty. Cache when the data is read far more often than changed, is expensive to get, and may be a little old.

**Caches exist at every level.** The best request is the one that never reaches you:

```mermaid
flowchart LR
  B[Browser cache] --> C[CDN] --> M[Memory of the process] --> R[Redis] --> D[(Database)]
```

| Strategy | Read | Write | Good for |
| --- | --- | --- | --- |
| **Cache-aside** | App checks the cache, then the database, then fills | App changes the database and *deletes* the cached value | The default |
| Read-through | Same, but the cache library loads | – | Same; a matter of code structure |
| **Write-through** | Nearly always a hit | Database and cache together | Read immediately after writing |
| **Write-behind** | From the cache | Cache now, database later | Counters, where a small loss is acceptable |
| Refresh-ahead | Always a hit | A job renews before expiry | Few, very expensive values |

[Cache](code/src/cache/cache.ts) is cache-aside in read-through form: `getOrLoad(key, load)`.

**Hit rate** is hits divided by all reads. With 90% hits the database gets one tenth of the reads. Going from 90% to 95% *halves* the database load again. But a high hit rate with wrong data is worthless.

**Interview check.** What would you *not* cache? *(Data for one request, balances used for a decision, data that changes on each read, private data in a shared key.)*

---

## Lesson 6: Cache-aside in detail

The version from every tutorial:

```ts
const cached = await redis.get(key);
if (cached) return JSON.parse(cached);
const value = await db.find(id);
await redis.set(key, JSON.stringify(value), 'EX', 60);
return value;
```

It has five problems. [cache.ts](code/src/cache/cache.ts) solves each of them.

**1. Stampede.** A popular key expires. 200 requests see "missing" and all ask the database. From [03-stampede.ts](code/src/examples/03-stampede.ts), with four simulated servers:

```text
simple cache-aside, 200 requests: 200 database queries
with a lease,       200 requests: 1 database query
```

On a miss, one caller receives a *lease*: a random token in Redis with a short life. The others wait briefly and read the result. If the loader hangs, they stop waiting and ask the database themselves.

**2. Stale fill.** This race is short, rare, and can leave a wrong price in the cache until the TTL ends:

```mermaid
sequenceDiagram
  participant A as Reader
  participant R as Redis
  participant D as Database
  participant B as Writer
  A->>R: missing
  A->>D: read: price 100
  B->>D: update: price 90
  B->>R: delete the key
  A->>R: store 100
  Note over R: 100 stays, although 90 is correct
```

The lease solves this too. The writer deletes the value *and the lease*. When the slow reader wants to store its old value, its token is no longer there, and the script refuses.

**3. Missing records.** `null` is not cached above, so requests for products that do not exist always reach the database. This is *cache penetration*, and attackers use it. We store "does not exist" too, with a short TTL. Creating the product must then also invalidate the key.

**4. Redis is down.** The simple version answers 500, although the database works. A cache must *fail open*: continue without it. That requires a fast failure, so [redis.ts](code/src/redis.ts) sets `commandTimeout` to 250 ms and switches off the offline queue. By default, commands would wait during a disconnect.

Be careful: without a cache the database receives *all* reads. Know whether it survives that. Limit parallel queries, and test it.

**5. Old shapes.** After a deployment the code expects `price.amount`, but the cache still contains `price`. Put a version into the prefix, `products:v2`, and old entries simply expire.

**Dates.** JSON turns a `Date` into text. Convert it back, or store numbers.

**Private data.** The key must contain everything that the answer depends on: user, language, currency. Otherwise customer A sees the data of customer B.

**Try it.** Remove the first line of the `FILL` script. Which test fails?

**Interview check.** Explain a cache stampede, and three ways to prevent it. *(Lease or lock, refreshing before expiry, serving the old value while renewing. Jitter helps against many keys expiring together.)*

---

## Lesson 7: Invalidation

> "There are only two hard things in Computer Science: cache invalidation and naming things." — Phil Karlton

**The order matters: change the database, then delete the key.**

| Order | What can go wrong |
| --- | --- |
| Delete, then update the database | Between the two, someone reads the old value and stores it again. Likely |
| Update the database, then *set* the cache | Two writers finish in different order; the older value stays |
| Update the database, then *delete* | Only the stale-fill race from Lesson 6, which the lease closes |

**If the delete fails** (Redis unreachable for a second), the old value stays until its TTL. For most data that is acceptable: choose the TTL so that it is. Where it is not, put the invalidation into the outbox (Module 6), or follow the database's change stream.

**One change, many keys.** A product appears in its own page, in lists, in search results.

1. **Do not cache lists**, only IDs with a short TTL, and take the products from the product cache with `MGET`. Often the simplest.
2. **Generation number.** All list keys contain a number: `list:g41:shoes:page1`. A change does `INCR` on the number. All old lists are then unreachable, and expire.
3. **Tags.** Keep a set of keys per product. Precise, but more to maintain.

Never use `KEYS list:*` followed by `DEL` in production.

**Is caching correct inside a transaction?** Invalidate *after the commit*. Before it, others still read, and store, the old value.

**Reading from a replica** has the same trap: you delete the key, and the next reader loads the *old* value from a replica that has not caught up. Load cache values from the primary.

**Try it.** In [app.ts](code/src/app.ts), move `cache.invalidate(id)` above the database update. All tests still pass, although this is a real bug. [Exercise 4](exercises.md#exercise-4-the-bug-that-all-tests-miss-60-min) asks you to write the test that finds it.

**Interview check.** Why delete the key instead of updating it?

---

## Lesson 8: Write-through and write-behind

**Write-through.** Save to the database, then put the *new* value into the cache. The next read is a hit.

The danger is order. Two requests save version 2 and version 3. Version 3 reaches Redis first, version 2 arrives later and overwrites it. In [write-strategies.ts](code/src/cache/write-strategies.ts), a script compares a version number, and an older version is refused. Mongoose documents can carry such a number (Module 4).

**Use it** for data that is read right after each write, such as user settings. Otherwise you fill the cache with things nobody reads.

**Write-behind.** Count in Redis, save in batches. 10,000 page views become one database update per product and minute.

```mermaid
flowchart LR
  V[Page view] -->|HINCRBY| P[pending]
  P -->|every minute: RENAME| B[batch 7f3a]
  B -->|save with batch ID| M[(MongoDB)]
  M -->|then delete| B
```

**Three details**

1. `RENAME` cuts off a batch atomically. Counting continues in a new hash, and no view falls between.
2. The batch is deleted only *after* saving. A crash leaves it, and the next run finds it.
3. So a batch may be saved twice. Each product remembers its last batch IDs and ignores a repeat. The test crashes on purpose at the worst moment, and the count is still exact.

**The price:** if Redis loses its memory, the views since the last flush are gone. Acceptable for views. Never do this with money or stock.

**Try it.** Remove `batches: { $ne: batchId }` from the filter and run the tests.

**Interview check.** Write-through or write-behind for a like counter? What if the likes decide who wins a prize?

[Next: part 2](theory-operations.md)
