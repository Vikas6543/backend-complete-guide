# Module 7: best practices

## Rules

| Do | Avoid | Because |
| --- | --- | --- |
| Measure and index first | A cache in front of a slow query | The problem returns with an empty cache |
| Database, then delete the key | Delete, then database | The old value comes back |
| A TTL on every cache key | "We invalidate correctly" | One place is always forgotten |
| `SET … EX` in one command | `SET`, then `EXPIRE` | A crash in between |
| Continue without the cache | 500 because of Redis | It is only a copy |
| Everything the answer depends on in the key | `dashboard` | One user sees the data of another |
| Version in the prefix | Same key after a format change | Old shapes after a deployment |
| Two instances: cache and jobs | One with `allkeys-lru` for both | Jobs are thrown away silently |
| `SCAN`, `UNLINK` | `KEYS`, large `DEL` | One slow command blocks all |
| Unique index for correctness | A lock for correctness | Locks can be lost |
| Queue for work, Pub/Sub for hints | Work through Pub/Sub | Messages disappear |
| Order ID in the job | The whole order | Old and private data in Redis |

## Common mistakes

- Caching errors or empty results of a failed query for an hour.
- Changing an object that came from an in-memory cache, and so changing it for everyone.
- Jobs without `removeOnComplete`.
- A worker inside the web process with heavy calculations.
- Nobody notices that the hit rate is 3%.
- No test for the case "Redis is down".

## Essential, useful, optional

| Level | Items |
| --- | --- |
| Essential | Cache-aside with TTL and invalidation, fast failure, shared rate limits, BullMQ with retries |
| Useful | Lease, jitter, caching of missing values, pipelines, separate instances |
| Depends | Two levels, streams, write-behind, locks with fencing |
| Rarely needed | Redis Cluster, Redlock, Redis as the main database |

## Review checklist

- [ ] Which measurement shows that this cache is needed?
- [ ] How old may the value be, and who agreed to that?
- [ ] Which writes change it? Does each one invalidate, after the commit?
- [ ] Can the key be influenced by a stranger?
- [ ] What happens with Redis down, full, or empty?
- [ ] Can this job run twice?
- [ ] Is the lock only for efficiency? If not, where is the fence?

[Next: production guide](production-guide.md)
