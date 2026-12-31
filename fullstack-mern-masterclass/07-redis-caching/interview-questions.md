# Module 7: interview questions

"I used Redis for caching" is where the conversation starts. The next questions are always: how did you invalidate, what happened when Redis was down, and how did you know that it helped?

## Beginner

<details><summary>1. What is Redis, and why is it fast?</summary>

An in-memory data structure server. Data is in memory, operations are simple, and a single thread executes commands without internal locking. It is used for caches, counters, sessions, queues and coordination.
</details>

<details><summary>2. Name five data structures and a use for each.</summary>

String: cached JSON or counters. Hash: a cart. List: recently viewed items. Set: unique members. Sorted set: leaderboards. Also streams, HyperLogLog and bitmaps.
</details>

<details><summary>3. What is cache-aside?</summary>

The application looks into the cache first. On a miss it reads the database and stores the result with a TTL. On a write it updates the database and then deletes the cached value.
</details>

<details><summary>4. What does TTL do, and why use it if you invalidate?</summary>

It removes the key after a time. It limits the damage when an invalidation is forgotten or fails, and removes data that nobody uses.
</details>

<details><summary>5. Redis or a variable in the process?</summary>

A variable is faster, but each server has its own copy, and it is lost on restart. Use Redis when several servers must agree.
</details>

## Intermediate

<details><summary>6. Why delete the key instead of writing the new value?</summary>

Two parallel updates may write to the cache in the wrong order, and the older one stays. Deleting has the same result in any order. It also avoids filling the cache with values nobody reads. If I need write-through, I compare versions.
</details>

<details><summary>7. What is a cache stampede?</summary>

Many requests miss the same key at once and all load it. Solutions: one loader per key through a lease or lock while the others wait, serving the old value during renewal, renewing early, and jitter so that many keys do not expire together.
</details>

<details><summary>8. What happens when Redis goes down?</summary>

It depends on the use. Cache: continue with the database, with short timeouts so that requests do not wait, and with a limit to protect the database. Rate limits: allow for normal routes, refuse for login. Sessions: users cannot be recognised. Jobs: the outbox keeps them until Redis is back.
</details>

<details><summary>9. LRU, LFU, noeviction?</summary>

LRU removes what was not used recently, LFU what is used rarely; both suit caches. <code>noeviction</code> refuses writes when memory is full; it is needed for jobs, sessions and locks. The policy applies per server, so use separate instances.
</details>

<details><summary>10. Pub/Sub, streams or BullMQ?</summary>

Pub/Sub stores nothing: for hints and live updates. Streams keep a log that several groups read. BullMQ is a job queue with retries, delays and schedules. Work that must be done never goes through Pub/Sub.
</details>

<details><summary>11. How do you prevent a job from being executed twice?</summary>

You reduce duplicates with a fixed <code>jobId</code>, but cannot exclude them: a worker may crash after the work and before marking it. So the job must be idempotent, through a unique record or the provider's idempotency key.
</details>

## Advanced

<details><summary>12. Describe a race that leaves old data in a correctly invalidated cache.</summary>

A reader misses and reads the old value from the database. A writer updates and deletes the key. Then the slow reader stores the old value. A lease prevents it: the invalidation also removes the reader's token, so its store is refused. A short TTL limits the effect.
</details>

<details><summary>13. Is a Redis lock safe?</summary>

For efficiency, yes: random token, expiry, compare before deleting, renewal. For correctness, no: the holder can pause longer than the lock lives, and a failover can lose it. Add a fencing token that the database checks, or use a unique index or a conditional update instead of a lock.
</details>

<details><summary>14. Why Lua scripts, if there is <code>MULTI</code>?</summary>

<code>MULTI</code> runs a list of commands without interruption, but cannot decide on the basis of a result inside it. <code>WATCH</code> allows that with retries. A script reads, decides and writes in one step. Keep it short, because it blocks the server. In a cluster all keys must be in the same slot.
</details>

<details><summary>15. How do you handle a hot key?</summary>

One key lives on one server, so adding servers does not help. Keep it for a few seconds in process memory, or store several copies under different names and read a random one. For a hot counter, split it into parts and add them up when reading.
</details>

<details><summary>16. Token bucket or sliding window?</summary>

A token bucket allows bursts up to its size and a steady average; it needs two numbers per user. A sliding log is exact but stores each request. A sliding window counter estimates from two counters. For web clients that load many things at once, I choose the token bucket.
</details>

## Scenario

<details><summary>17. The product page takes 800 ms. The team wants Redis.</summary>

I look at the query first: index, number of queries, amount of data. Often that is enough. If the page is read far more often than changed, a cache helps further. I agree on an acceptable age, start with one route, and measure hit rate, latency and database load before and after.
</details>

<details><summary>18. A customer sees another customer's data.</summary>

An incident, so first switch off the suspicious cache, and check the CDN as well. Likely causes: a key without the user ID, or a CDN that stored a private answer because <code>Cache-Control: private</code> or <code>no-store</code> was missing. Find out who was affected, delete the entries, inform the responsible people, and add a test with two users for each cached route.
</details>

<details><summary>19. A sale starts at 12:00, with 50,000 waiting users.</summary>

Fill the caches before. Serve the page from a CDN. One loader per key. Limit requests, or use a waiting room. The purchase itself does not use the cache: conditional update in the database, or tokens in Redis in front of it. Test with an empty cache.
</details>

## Debugging

<details><summary>20. Redis memory grows every week.</summary>

Look for keys without TTL (sample with <code>SCAN</code> and <code>TTL</code>) and for large ones with <code>--bigkeys</code>. Usual causes: completed jobs that are never removed, sets or lists without a limit, user input in key names, old key versions without a lifetime.
</details>

<details><summary>21. All Redis calls sometimes take 300 ms.</summary>

Commands run one at a time, so look for one slow command: <code>SLOWLOG GET</code>. Candidates: <code>KEYS</code>, reading huge collections, deleting large keys, long scripts. If the slow log is empty, check the network, snapshots, swapping, and whether Node's own event loop is blocked, since then every call looks slow.
</details>

<details><summary>22. BullMQ jobs disappear without an error.</summary>

First the eviction policy: with <code>allkeys-lru</code> Redis deletes them when memory is full. Then: <code>removeOnFail</code> set to true, a second environment using the same Redis and prefix, whose worker takes the jobs, or a job with an existing <code>jobId</code>, which is ignored on purpose.
</details>

## Coding

| Task | Look for |
| --- | --- |
| `getOrLoad(key, ttl, load)` | Errors not cached, <code>null</code> handled, one loader ([cache.ts](code/src/cache/cache.ts)) |
| Rate limiter for several servers | Atomic, expiry, clock ([rate-limit.ts](code/src/limits/rate-limit.ts)) |
| `withLock` | Token, expiry, safe release ([lock.ts](code/src/locks/lock.ts)) |
| LRU cache in memory | `Map` keeps insertion order; constant time |
| Daily leaderboard | Sorted set per day, expiry |
| Job with retries | Permanent errors, idempotency ([order-emails.ts](code/src/jobs/order-emails.ts)) |

## Architecture

<details><summary>23. Design the caching for an online shop.</summary>

CDN for images and public pages. Products: cache-aside with invalidation after each update. Lists: IDs with a short TTL, details from the product cache. Stock: displayed with a TTL of seconds, checked in the database when ordering. Carts: Redis with persistence, or the database, since customers are annoyed when they vanish. Personal pages: no shared cache. Separate instance for jobs and sessions. For each entry I state the acceptable age and the behaviour without Redis.
</details>

<details><summary>24. How do you keep in-memory caches on 20 servers in step?</summary>

Never perfectly. Send invalidations through Pub/Sub, clear everything after a reconnect, and keep a lifetime of seconds as the limit. If a value must never be old, it does not belong in a local cache.
</details>

<details><summary>25. Design a job system for one million emails per night.</summary>

One job creates batches by reading customers in pages, each batch becoming jobs with a fixed ID per customer and campaign. Several workers, with the provider's rate limit set for the whole queue. Separate queues, so that login codes are not behind the campaign. Remove completed jobs early. Check unsubscribes at the moment of sending. Stop automatically when the bounce rate rises. Watch the oldest waiting job and compare the number sent with the number planned.
</details>

[Back to the module](README.md) · [Next: Module 8](../08-realtime-applications/README.md)
