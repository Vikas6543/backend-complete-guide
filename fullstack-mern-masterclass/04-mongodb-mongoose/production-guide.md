# Module 4: production guide

## Changing a live schema

Old and new code run together during every deployment. So change in stages:

```mermaid
flowchart LR
  A["Expand<br/>write old and new"] --> B["Backfill<br/>small batches"] --> C["Switch reads"] --> D["Contract<br/>remove the old"]
```

Each arrow is a separate deployment, and each can be rolled back until the last. Module 13 automates this.

**Indexes:** add before the code that needs them, remove after the code that used them. Before dropping one, *hide* it (`hidden: true`). If something slows down, unhide it instantly instead of rebuilding for an hour.

## Sizing connections

```text
instances × maxPoolSize × 2 (during a deploy) < 80% of the connection limit
```

## When the database is unavailable

| Part | Behaviour |
| --- | --- |
| `/livez` | Still 200. Restarting the app does not repair a database |
| `/readyz` | 503. No traffic is sent |
| Requests | Fail within seconds because of the timeouts in [db.ts](code/src/lib/db.ts) |
| Startup | Exits with an error, so a broken deploy does not replace a working one |

A caution: if every instance reports "not ready" at once, the load balancer has nowhere to send traffic. Some teams keep readiness independent of shared dependencies and answer 503 per request. Choose deliberately.

## Incident example: the slow Monday

**09:05.** Order list p95 rises from 60 ms to 9 s. Database CPU is at 95%.

**09:08.** The profiler shows one query with most of the total time: documents examined 1.2 million, returned 20.

**09:12.** Friday's release added "sort by total" for admins. No index supports it. On Monday morning, 40 admins opened the page.

**Mitigate.** Turn off that sort option with a feature flag. CPU falls within a minute.

**Fix.** Add `{ status: 1, totalPaise: -1, _id: -1 }`, then enable the option again.

**Prevent.** Plan tests for list queries, `maxTimeMS` on user queries, staging data at a realistic size, and an alert on the ratio of examined to returned documents.

**What not to do.** Raising the pool size at 09:06 would have sent *more* slow queries to a struggling database.

## Data protection

- One database user per service, with only the rights it needs.
- Encryption in transit (default in Atlas) and at rest.
- Personal data: know where it is, how long you keep it, and how you delete it, including in copies such as `userName` in reviews and in backups.
- Never copy production data to a laptop. Mask it for staging.

## Readiness checklist

- [ ] Indexes created by a deployment step and verified with `explain`
- [ ] `autoIndex` off
- [ ] Write concern `majority` for data that matters
- [ ] Timeouts and `maxTimeMS` set
- [ ] Connection count calculated, including deployments
- [ ] Restore tested within the last quarter, time recorded
- [ ] Alerts on CPU, connections, disk, replication lag, slow queries
- [ ] No public network access; secrets not in the repository

[Next: interview questions](interview-questions.md)
