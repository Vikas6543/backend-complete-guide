# Cheat sheet: Module 7

**First question:** what happens if Redis restarts empty?

| Structure | Use |
| --- | --- |
| String | JSON, counter, code with expiry |
| Hash | Cart, object with fields |
| List | Latest N (`LPUSH` + `LTRIM`) |
| Set | Unique members |
| Sorted set | Ranking, schedule |
| Stream | Event log |
| HyperLogLog | "About how many different?" |

**Cache-aside:** read cache → miss → database → store with TTL. **Write:** database → *then* delete the key.

| Problem | Answer |
| --- | --- |
| Stampede | One loader (lease), old value while renewing |
| Stale fill | Invalidation also deletes the lease |
| Missing records | Cache `null` for a short time |
| All expire together | Jitter |
| Redis down | Short timeout, go to the database |
| New data shape | Version in the prefix |
| Wrong user's data | Everything it depends on goes into the key |

**Policy:** cache → `allkeys-lfu` or `lru`. Jobs, sessions, locks → `noeviction`, on a separate instance.

**Lock:** `SET key token NX PX ttl` · compare before `DEL` · renew · good for *efficiency*; for *correctness* use fencing or a unique index.

**Rate limit:** atomic script · Redis's clock · product page allows on failure, login refuses.

**Pub/Sub:** not stored · own connection · after a gap, clear everything.

**BullMQ:** `jobId` · ID only as data · attempts, backoff, jitter · `UnrecoverableError` · remove old jobs · `on('error')` · `close()` on `SIGTERM` · may run twice.

**Never in production:** `KEYS`, `MONITOR`, `FLUSHALL`, `SET` then `EXPIRE`, Redis on the internet.
