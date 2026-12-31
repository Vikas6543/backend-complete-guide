# Cheat sheet: Module 4

**Model from queries.** Read together + bounded + owned → embed. Unlimited, shared or independent → reference. Copy values that are historical facts.

**Index order:** equality → sort → range. `{a, b, c}` serves `a`, `a b`, `a b c`, not `b`.

| In `explain` | Want |
| --- | --- |
| Stage | `IXSCAN` |
| `SORT` | Absent |
| Examined ÷ returned | About 1 |

| Need | Use |
| --- | --- |
| No overselling | `{ _id, stock: { $gte: n } }` with `$inc` |
| One winner on a status change | Old status in the filter |
| Form edits | `optimisticConcurrency` |
| No duplicates | Unique index, code 11000 |
| Same array element | `$elemMatch` |
| Several documents, all or nothing | `withTransaction`, `{ session }` everywhere |
| Fast reads | `lean()`, projection |
| Automatic expiry | TTL index, and check in code |
| Only some documents | Partial index |

**Mongoose traps:** updates skip `save` hooks · updates skip validators without `runValidators` · `unique` is an index, not a validator · `populate` can expose fields.

**Pipeline order:** `$match` → `$group` → `$sort` → `$limit` → `$lookup`.

**Operations:** connections = instances × pool · `w: majority` · replication is not backup · hide an index before dropping it · expand, backfill, switch, contract.
