# Module 7: production guide

## Setup

```mermaid
flowchart LR
  W[web × 3] --> C[("Redis: cache<br/>allkeys-lfu, no persistence")]
  W --> Q[("Redis: jobs, sessions<br/>noeviction, AOF, replica")]
  J[worker × 2] --> Q
  W & J --> DB[(MongoDB)]
```

Use a managed service, such as Amazon ElastiCache (Module 14), Redis Cloud or Upstash. Running it yourself means backups, failover and updates at night. Check with a hosted service that `noeviction` can be set and that blocking commands are allowed, because BullMQ needs both. Services that charge per command can become expensive with BullMQ, since workers ask all the time.

*Memurai Developer* is for development only; its licence does not allow production use.

## Settings

| Setting | Cache | Jobs and sessions |
| --- | --- | --- |
| `maxmemory-policy` | `allkeys-lfu` or `allkeys-lru` | `noeviction` |
| Persistence | None | AOF, `everysec` |
| Replica | Optional | Yes |
| Client | `commandTimeout` short, no offline queue | `maxRetriesPerRequest: null` for workers |

Plan memory as: average size × number of keys, plus overhead, plus about half as reserve for snapshots and peaks.

## What to watch

| Signal | Means |
| --- | --- |
| Hit rate falls suddenly | A key changed with a deployment, or memory is too small |
| `evicted_keys` on the jobs instance above 0 | Wrong policy: act immediately |
| Memory above 80% | Missing TTLs, or real growth |
| Oldest waiting job | Too few workers, or a slow provider |
| Failed jobs | Look at them today |
| Errors in the cache client | The database is receiving all reads |

## Deploying

- **Changed the stored shape?** Raise the version in the prefix. During the rollout, old and new servers then use separate keys. Expect a cold cache, so raise the version of one cache at a time.
- **Changed the data of a job?** Old jobs are still waiting. The worker must understand both forms. Deploy workers first.
- **Workers** need time to stop: call `worker.close()` on `SIGTERM`, and give the container a longer stop time than your longest job.

## Incident example: the sale that took down the shop

**Report.** At 10:00 a sale starts. At 10:01 the site is down for 12 minutes. Redis is healthy.

**Evidence.** The database CPU is at 100%, with thousands of identical queries for the sale list. The hit rate fell from 97% to 4% at exactly 10:00.

**Cause.** An editor published the sale. The code deleted the key of the sale list, and also of all 300 products in it. 8,000 waiting visitors asked for them at the same moment. Each query became slower, so more requests found the cache still empty. The system could not recover by itself, because every restart began with an empty cache.

**Contain.** A static page at the CDN for the sale list. Then the traffic was let back in step by step, so that the cache could fill.

**Prevent**

1. One loader per key (lease), so 8,000 requests become one query.
2. Serve the old list while renewing it.
3. Fill the sale's cache *before* 10:00 with a job.
4. Limit the number of parallel database queries per server, and answer 503 above that. A fast "try again" is better than a slow collapse.
5. Load test with an *empty* cache.

**Lesson.** With 97% hits, the database had not seen the real traffic for a year. The cache had become necessary for survival, and nobody had noticed the change.

## Readiness checklist

- [ ] Cache and jobs use separate instances with the right policy
- [ ] Not reachable from the internet; password or ACL, and TLS
- [ ] Tested: Redis stopped, Redis slow, cache empty under load
- [ ] Every cache key has a TTL and a version
- [ ] Alerts for memory, evictions, failed jobs and the oldest waiting job
- [ ] Job data and cached values contain no unnecessary private data
- [ ] Workers stop cleanly
- [ ] Important jobs are created through an outbox
- [ ] The restore of the jobs instance has been tried

[Next: interview questions](interview-questions.md)
