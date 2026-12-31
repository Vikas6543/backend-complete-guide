# Module 7 theory, part 2: coordination, jobs and operations

Lessons 9 to 15. [Part 1](theory.md) covers Redis itself and caching.

---

## Lesson 9: Distributed caching

**In simple terms.** With several servers, a cache in the memory of each one gives different answers. A shared cache gives one answer, but costs a network call.

| | In process memory | Shared (Redis) | Both |
| --- | --- | --- | --- |
| Speed | Microseconds | About a millisecond | Mostly microseconds |
| Same value everywhere | No | Yes | Nearly |
| Survives a deployment | No | Yes | Partly |
| Effort | Low | Medium | High |

**Two levels.** [two-level-cache.ts](code/src/cache/two-level-cache.ts) keeps a few hundred hot values in the process, in front of Redis. When something changes, a message tells all servers to forget the key. Messages can be lost, so the local lifetime must be short: seconds.

**When is it worth it?** For a few values that nearly every request reads, such as feature flags, or when a single key is so popular that it alone keeps Redis busy (a *hot key*). Not before you have measured a problem.

**How are keys spread over many Redis servers?** In Redis Cluster each key belongs to one of 16,384 *slots*, calculated from its name, and each server owns some slots. Adding a server moves some slots, not all keys. With simple `hash(key) % servers`, nearly every key would move. *Consistent hashing* is the general name for avoiding that.

A script or transaction can use only keys in the same slot. Text in braces decides the slot: `products:{kb-1}` and `products:{kb-1}:lease` stay together. That is why [cache.ts](code/src/cache/cache.ts) uses braces.

**Interview check.** Why is `hash(key) % n` a bad way to spread a cache?

---

## Lesson 10: Pub/Sub

**In simple terms.** A radio. Whoever is listening now hears it. Nobody else ever will.

```ts
await subscriber.subscribe('cache:invalidate');
subscriber.on('message', (channel, key) => local.delete(key));
await redis.publish('cache:invalidate', 'kb-1');   // returns the number of listeners
```

| | Pub/Sub | Stream | BullMQ job |
| --- | --- | --- | --- |
| Stored | No | Yes | Yes |
| Receiver was offline | Message lost | Reads it later | Runs later |
| Who receives it | Everyone listening | Each group, one member | One worker |
| Use it for | "Forget this key", live updates | Event log between services | Work that must be done |

**Two practical points**

- A subscribed connection cannot run normal commands, so use a second connection.
- After a reconnect you have missed messages, and you do not know which. Our cache then clears *everything* local. Always ask: "what do I do after a gap?"

Module 8 uses Pub/Sub to connect several Socket.IO servers.

**Common mistake.** Sending "order placed" through Pub/Sub to a worker. During each deployment some orders disappear.

**Interview check.** Pub/Sub or streams for an audit log?

---

## Lesson 11: Distributed locks

**In simple terms.** Three servers, one task: only one may do it now. In one process you would use a flag. Between processes, the flag must live in a shared place.

**The naive version, and what is wrong with it**

| Code | Problem |
| --- | --- |
| `GET`, then `SET` | Two clients both see "free" |
| `SET key 1 NX` without expiry | A crash locks it forever |
| `SET key 1 NX PX 10000` and `DEL` at the end | Your work took 12 s, the lock expired, B took it, and your `DEL` removes **B's** lock |

[lock.ts](code/src/locks/lock.ts) stores a random token, deletes only if the token is still its own, and extends the lock while the work runs.

**The uncomfortable truth.** Even a correct Redis lock is not a guarantee:

```mermaid
sequenceDiagram
  participant A as Worker A
  participant L as Lock
  participant B as Worker B
  participant D as Database
  A->>L: acquire: fence 33
  Note over A: long pause (GC, sleeping laptop)
  Note over L: lock expires
  B->>L: acquire: fence 34
  B->>D: write with 34: accepted
  A->>D: write with 33: refused, 34 was already seen
```

A does not know that it slept. A Redis failover can also lose the lock, because replication is asynchronous. The solution is a **fencing token**: a number that grows with each owner. The *database* remembers the highest number and refuses older ones. The protection sits where the data is.

**Two reasons to lock**

- **Efficiency:** two servers should not calculate the same report. If it happens once a year, no harm. A Redis lock is ideal.
- **Correctness:** stock must not be sold twice. Do not rely on a lock. Use a conditional update, a unique index or a transaction (Module 4). Then you usually do not need the lock at all.

**Redlock** is an algorithm over several independent Redis servers. Its safety is disputed; read [Kleppmann's analysis](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html) and the [Redis documentation](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/). The practical answer remains: fencing, or the database.

**Try it.** Change the release script to a plain `DEL`. Which test fails?

**Interview check.** Two servers must not process the same payment. Would you use a Redis lock?

---

## Lesson 12: Rate limiting

**In simple terms.** Count requests per person and refuse when there are too many. The counter must be shared. Otherwise four servers allow four times as much, which was the weakness in Module 3.

| Algorithm | Idea | Remark |
| --- | --- | --- |
| Fixed window | Counter per minute | Simple. Twice the limit is possible around the change of minute |
| Sliding log | Time of every request, in a sorted set | Exact, needs much memory |
| Sliding window counter | Mix of the current and previous window | Good compromise |
| **Token bucket** | A bucket refills steadily; each request takes a token | Allows short bursts. Used here |

A browser loads a page with 15 requests at once, then nothing. That is normal behaviour, and a token bucket fits it: a burst of 60, and on average 600 per minute.

**Why a script?** Reading the bucket, calculating and writing must be one step. With separate commands, 40 parallel requests all read "10 left". The test sends 40 requests over two connections, and exactly 10 pass.

**Whose clock?** The script uses `TIME` from Redis. Servers' clocks differ.

**Per what?** By user ID when logged in, by IP address otherwise. Offices share one address, and IPv6 users have very many: limit their /64 network, not the single address. Combine limits for sensitive routes: login per account *and* per address.

**If Redis is down?** This is a decision, not a detail. For a product page: allow. For login and one-time codes: refuse, because otherwise an attacker who can disturb Redis gets unlimited guesses.

**In your own project** use [`express-rate-limit`](https://github.com/express-rate-limit/express-rate-limit) with its Redis store, unless you need special behaviour. Large attacks must be stopped before your server, at a CDN or firewall.

**Interview check.** Design a rate limiter for an API with 20 servers.

---

## Lesson 13: Session storage

Module 5 stored sessions in MongoDB. Redis is popular for this: one fast look-up per request, and expiry is built in.

[session-store.ts](code/src/sessions/session-store.ts) shows the points that matter:

1. **Random ID, and only its hash in Redis.** Whoever can read Redis cannot use the sessions.
2. **Two limits.** Idle: 30 minutes without use. Absolute: 12 hours in any case. With only a sliding limit, a stolen session lives forever.
3. **Logging out everywhere.** Searching for all sessions of a user is slow and misses one that is being created. Instead, each user has a random *family* value, copied into each session. Deleting that one key ends all sessions in one atomic step.
4. **Fail safely.** Why not a counter that starts at 0? If Redis loses the counter, it would be 0 again, and old sessions would become valid again. With a random value, a loss means "log in again".

**Requirements for Redis:** `noeviction`, or people are logged out at random when memory is full. Enable persistence, or everybody is logged out by a restart.

**Is it worth it?** If your database is healthy, sessions in MongoDB with a TTL index are fine, and one system less can fail. `express-session` with `connect-redis` is the ready-made option.

**Interview check.** What happens to logged-in users when Redis restarts?

---

## Lesson 14: BullMQ and background jobs

Module 6 built a small queue in memory to show the ideas. [BullMQ](https://docs.bullmq.io/) offers them with storage in Redis.

```mermaid
stateDiagram-v2
  [*] --> waiting: add
  [*] --> delayed: add with delay
  delayed --> waiting: time reached
  waiting --> active: worker takes it
  active --> completed: success
  active --> delayed: error, attempts left
  active --> failed: no attempts left, or UnrecoverableError
  failed --> waiting: retried by a person
  active --> waiting: worker died (stalled)
```

[order-emails.ts](code/src/jobs/order-emails.ts) contains one queue and one worker. The important lines:

| Setting | Why |
| --- | --- |
| `jobId` made from the order | Adding twice creates one job, as long as the first is still stored |
| `attempts`, exponential `backoff`, `jitter` | Short failures heal; not all retry together |
| `UnrecoverableError` | A wrong address does not improve |
| `removeOnComplete`, `removeOnFail` | Finished jobs otherwise stay forever and fill Redis |
| `data` holds only the ID | Current data, small jobs, no private data in Redis |
| `key: job.id` for the provider | A repeated request does not send a second email |
| `worker.on('error')` | An unhandled error event stops the process |
| `maxRetriesPerRequest: null` | BullMQ requires it, because workers wait for a long time |

**A job can run twice.** The worker holds a lock and renews it. If the process dies, or if heavy calculation blocks the event loop so that the renewal is late, another worker takes the job: it has *stalled*. So jobs must be idempotent. Move heavy calculations into a sandboxed processor, which runs in its own process or thread.

**Schedules.** `upsertJobScheduler` with a fixed name creates one schedule, even if ten servers call it at startup. Give a time zone. In tests, three servers create exactly one.

**Is adding the job safe?** Saving the order and adding a job are two systems: the dual-write problem from Module 6. Write to the outbox in the order's transaction, and let the relay call `queue.add` with the message ID as `jobId`. A repeated relay then does no harm.

**Other features:** priorities, delays, rate limits per queue, parent and child jobs (*flows*), and dashboards such as Bull Board. Put a dashboard behind admin login, since it shows job data.

**Worker process.** Run workers as a separate process, and call `worker.close()` on `SIGTERM`. It finishes current jobs first.

**Try it.** Run `npm run demo`. The first attempt to send fails on purpose. Look for "attempt 2".

**Interview check.** A job sends an email and crashes before it is marked as completed. What happens, and what do you do about it?

---

## Lesson 15: Running Redis

**Persistence**

| | RDB snapshot | AOF log |
| --- | --- | --- |
| How | The whole memory, every few minutes | Every write, flushed each second by default |
| You may lose | Minutes | About a second |
| Use it for | Caches, backups | Jobs, sessions |

Use both for data that matters. For a pure cache, none is needed.

**High availability.** A replica copies the primary *asynchronously*, so the last writes can be lost at a failover, even when Redis had answered "OK". *Sentinel* or your cloud provider switches over automatically. *Cluster* additionally splits the data over several primaries. Most applications need a primary and a replica, not a cluster.

**Security**

- Never reachable from the internet. Open Redis servers are found and abused within hours.
- Password or ACL users, TLS outside a private network.
- Block dangerous commands (`FLUSHALL`, `KEYS`, `CONFIG`) for the application's user.
- Redis contains private data: sessions, job data, cached profiles. Apply the same rules as for the database.

**What to watch:** used memory compared with the limit, evicted keys, hit rate, connected clients, slow commands (`SLOWLOG GET`), replication delay. `redis-cli --bigkeys` finds large keys.

**Interview check.** Redis said OK, and the data is gone. How is that possible?

[Next: practical examples](practical-examples.md)
