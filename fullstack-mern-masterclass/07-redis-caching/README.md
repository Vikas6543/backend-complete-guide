# Module 7: Redis and Caching

> **Status: written.** All code in `code/` is type-checked, tested and has been run on Node.js 24 with a real Redis-compatible server (Memurai, Redis API 8.2) and a real MongoDB. Cluster, Sentinel and persistence are explained, but were not run.

- **Phase:** 3 (Architecture and integrations)
- **Estimated time:** 20 hours
- **Prerequisites:** Modules 4 and 6

Adding a cache takes ten minutes. Then a customer sees yesterday's price, and nobody can explain why. This module starts with that second part: which races exist, and how a small amount of care removes them. After that you use Redis for the things that several servers must share: locks, limits, sessions and jobs.

## Outcomes

1. Decide whether a cache is needed, and at which level.
2. Implement cache-aside without stampedes, stale fills or failures when Redis is down.
3. Choose TTL, eviction policy and data structure for a task.
4. Explain what a Redis lock guarantees, and what it does not.
5. Share rate limits and sessions between servers.
6. Run reliable background jobs with BullMQ.

## Lessons

| # | Lesson | Code |
| --- | --- | --- |
| 1 | [What Redis is](theory.md#lesson-1-what-redis-is) | [02-round-trips.ts](code/src/examples/02-round-trips.ts) |
| 2 | [In-memory and key-value storage](theory.md#lesson-2-in-memory-and-key-value-storage) | – |
| 3 | [Data structures](theory.md#lesson-3-data-structures) | [01-data-structures.ts](code/src/examples/01-data-structures.ts) |
| 4 | [TTL and eviction](theory.md#lesson-4-ttl-and-eviction) | [04-eviction.ts](code/src/examples/04-eviction.ts) |
| 5 | [Caching strategies](theory.md#lesson-5-caching-strategies) | – |
| 6 | [Cache-aside in detail](theory.md#lesson-6-cache-aside-in-detail) | [cache.ts](code/src/cache/cache.ts), [03-stampede.ts](code/src/examples/03-stampede.ts) |
| 7 | [Invalidation](theory.md#lesson-7-invalidation) | [app.ts](code/src/app.ts) |
| 8 | [Write-through and write-behind](theory.md#lesson-8-write-through-and-write-behind) | [write-strategies.ts](code/src/cache/write-strategies.ts) |
| 9 | [Distributed caching](theory-operations.md#lesson-9-distributed-caching) | [two-level-cache.ts](code/src/cache/two-level-cache.ts) |
| 10 | [Pub/Sub](theory-operations.md#lesson-10-pubsub) | [two-level-cache.ts](code/src/cache/two-level-cache.ts) |
| 11 | [Distributed locks](theory-operations.md#lesson-11-distributed-locks) | [lock.ts](code/src/locks/lock.ts) |
| 12 | [Rate limiting](theory-operations.md#lesson-12-rate-limiting) | [rate-limit.ts](code/src/limits/rate-limit.ts) |
| 13 | [Session storage](theory-operations.md#lesson-13-session-storage) | [session-store.ts](code/src/sessions/session-store.ts) |
| 14 | [BullMQ and background jobs](theory-operations.md#lesson-14-bullmq-and-background-jobs) | [order-emails.ts](code/src/jobs/order-emails.ts) |
| 15 | [Running Redis](theory-operations.md#lesson-15-running-redis) | – |

Then: [practical examples](practical-examples.md) → [exercises](exercises.md) → [best practices](best-practices.md) → [production guide](production-guide.md) → [interview questions](interview-questions.md)

## Setup

You need a Redis program on your computer:

| System | Install |
| --- | --- |
| Windows | [Memurai Developer](https://www.memurai.com/get-memurai) (free for development), or Redis inside WSL |
| macOS | `brew install redis` |
| Linux | `sudo apt install redis-server` |
| Docker | `docker run --rm -p 6390:6379 redis:8`, then set `REDIS_URL=redis://127.0.0.1:6390` |

```bash
cd code
npm install
npm test
npm run demo
```

**You do not need to start Redis.** Tests and examples start their own temporary server on a free port, and stop it afterwards. A Redis that already runs on your computer is not touched, unless you set `REDIS_URL`. A few tests stop the server on purpose, so they always need a local program, even if you use Docker for the rest.

If npm reports the wrong Node.js version, see [Troubleshooting](../01-javascript-typescript/README.md#troubleshooting), or run directly:

```bash
node --import tsx src/demo.ts
node --import tsx --test test/cache.test.ts
```

## Further reading

- [Redis: data types](https://redis.io/docs/latest/develop/data-types/) and [eviction](https://redis.io/docs/latest/develop/reference/eviction/)
- [BullMQ documentation](https://docs.bullmq.io/)
- [Scaling Memcache at Facebook](https://www.usenix.org/system/files/conference/nsdi13/nsdi13-final170_update.pdf), the source of the lease idea
- [AWS Builders' Library: caching challenges and strategies](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/)

## Before Module 8

You should be able to draw the stale-fill race from memory, and to say what happens to each kind of data if Redis restarts empty. Module 8 (real-time) uses Redis Pub/Sub to connect several WebSocket servers.

[Previous: Module 6](../06-backend-architecture/README.md) · [Next: Module 8](../08-realtime-applications/README.md) · [Roadmap](../ROADMAP.md)
