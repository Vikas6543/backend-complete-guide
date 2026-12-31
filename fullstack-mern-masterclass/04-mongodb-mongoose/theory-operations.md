# Module 4 theory, part 2: Mongoose, correctness and operations

Lessons 8 to 17. [Part 1](theory.md) covers modelling and queries.

> Lessons 12, 13, 15 and 16 describe multi-server and hosted features. Their commands follow the official documentation, but were not run while writing this module, which used a single-node replica set.

---

## Lesson 8: Mongoose schemas, models and validation

**In simple terms.** Mongoose sits on top of the MongoDB driver. A *schema* describes documents, a *model* works with one collection, and a *document* is one loaded object with methods such as `save()`.

**Do you need it?** It gives casting, validation, defaults and population. The plain driver with Zod is a good, thinner alternative. Teams using MERN mostly expect Mongoose, so this course uses it and keeps it behind a repository.

**Two layers of validation, two jobs**

| | Zod at the edge | Mongoose schema |
| --- | --- | --- |
| Protects against | Bad requests | Bugs in your code, scripts, other callers |
| Failure means | 400 | 500: something is wrong |

MongoDB itself can validate too, using `$jsonSchema`. That is **useful** when several programs write to one collection.

**Settings used in [product.model.ts](code/src/products/product.model.ts)**

- `strict: 'throw'`: unknown fields cause an error. The default silently drops them, which hides typing mistakes.
- `immutable: true` on `createdAt`.
- Explicit TypeScript interface for the stored document, separate from the API type. `_id` and `Date` are storage details that should not leak out.

**The validation trap.** From [05-mongoose.ts](code/src/examples/05-mongoose.ts), with `min: 18`:

```text
create: User validation failed: age: Path `age` (5) is less than minimum allowed value (18).
updateOne stored age 5
runValidators: Validation failed: age: Path `age` (6) is less than minimum allowed value (18).
```

`updateOne` and `findOneAndUpdate` **do not validate** unless you pass `runValidators: true`.

**`lean()`** returns plain objects without creating documents. It is faster and uses less memory. Use it for all reads you do not intend to `save()`. The cost is no virtuals, methods or getters.

**`unique: true` is not a validator.** It creates an index. If that index was never built, duplicates are accepted.

**Try it.** Remove `lean` from the repository and measure a list of 100 products.

**Interview check.** Why can invalid data exist although the schema forbids it?

---

## Lesson 9: Hooks and population

**Hooks (middleware)** run code before or after an operation. They suit small matters local to one document, such as normalising a field.

From the example: `create` ran the save hook; `updateOne` did not.

```mermaid
flowchart LR
  S["save(), create()"] --> H["pre('save') runs"] --> D["Database"]
  U["updateOne(), findOneAndUpdate()"] -->|"skips it"| D
  B["insertMany(), bulkWrite()"] -->|"skips it"| D
```

This has caused real security incidents: a password hashed in `pre('save')`, then changed somewhere through `updateOne`, is stored as plain text. Hash passwords in an explicit service function (Module 5).

**Avoid in hooks:** sending email, calling other services, changing other collections. The code becomes hard to follow, and a transaction retry would run them twice.

**Population** replaces an ID with the document it points to, using a second query. The N+1 problem, measured for 20 posts:

```text
N+1 loop: 21 queries
populate: 2 queries
```

It is not a join, so you cannot filter posts by the author's name with it. Use `$lookup` for that. Name the fields you want (`populate('author', 'name')`), or you may send the author's password hash to the client. If the referenced document was deleted, you get `null`: MongoDB has no foreign keys.

**Try it.** Print the commands that a nested `populate` sends.

**Interview check.** How does `populate` differ from `$lookup`?

---

## Lesson 10: Concurrency

**In simple terms.** "Read, change, write" goes wrong when two people do it at the same moment. The second write erases the first. This is a *lost update*.

```mermaid
sequenceDiagram
  participant A as Buyer A
  participant D as stock = 1
  participant B as Buyer B
  A->>D: read stock: 1
  B->>D: read stock: 1
  A->>D: write 0, sold
  B->>D: write 0, sold
  Note over D: One item, two buyers
```

**Remedy 1: one atomic operation.** Put the condition into the filter:

```ts
const product = await Products.findOneAndUpdate(
  { _id: productId, stock: { $gte: quantity } },
  { $inc: { stock: -quantity } },
);
if (!product) throw new AppError('CONFLICT', 'Not enough stock');
```

Check and change cannot be separated. **This is the most important pattern in the module.** It also protects status changes: `{ _id, status: 'pending' }` lets only one caller cancel.

**Remedy 2: optimistic concurrency**, for people editing forms. Each document carries a version, and saving requires that it has not changed. With `optimisticConcurrency: true`, Mongoose does it on `save()`. From [06-concurrency.ts](code/src/examples/06-concurrency.ts):

```text
second save: VersionError
name kept: Keyboard A
```

Tell the user "someone else changed this" and show both versions.

| | Atomic update | Optimistic version | Lock |
| --- | --- | --- | --- |
| Best for | Counters, stock, status | Forms, rare conflicts | Long exclusive work |
| On conflict | No match | Retry or ask the user | Others wait |

**Common mistake.** Testing one request at a time. These bugs appear only under parallel load. [orders.test.ts](code/test/orders.test.ts) sends 20 buyers after 5 items and requires exactly 5 successes.

**Interview check.** How do you avoid overselling the last ticket?

---

## Lesson 11: Transactions

**In simple terms.** Several changes, all or nothing.

**First ask whether you need one.** A write to a single document is already atomic, including all its embedded parts. Good modelling removes most transactions. Placing an order really changes several products and creates an order, so [order.store.ts](code/src/orders/order.store.ts) uses one.

From [04-transactions.ts](code/src/examples/04-transactions.ts):

```text
without a transaction, money vanished: { a: 70, b: 0 }
crash inside a transaction, rolled back: { a: 100, b: 0 }
after 10 concurrent transfers of 10: { a: 0, b: 100 }
succeeded: 7 | callback ran more often than 10 times: true
```

Look at the last line. When two transactions touch the same document, one fails with a *write conflict*, and `withTransaction` **runs your callback again**.

**Rules for the callback**

1. No emails, HTTP calls or queue messages. They cannot be rolled back and may happen twice.
2. No state kept outside between attempts. Start each attempt fresh.
3. Pass `{ session }` to *every* operation. One without it is outside the transaction, silently.
4. Do not run operations in parallel inside one transaction.
5. Keep it short. The default limit is 60 seconds.

**How it works.** Reads see one consistent snapshot. Writes become visible together at commit. `writeConcern: majority` means a commit survives the loss of one server. Transactions need a replica set, even one with a single node.

**"Save, then publish an event"** has a gap: the process may die between the two. Save the event in the same transaction, and let a separate process send it. This is the *outbox pattern* (Module 6).

**Try it.** Remove `{ session }` from the order creation. Which test fails? Does any?

**Interview check.** Why must transaction callbacks be safe to repeat?

---

## Lesson 12: Replica sets

**In simple terms.** Several servers hold the same data. One takes the writes. If it dies, another takes over.

```mermaid
flowchart TD
  A["Application"] -->|"writes, and reads by default"| P["Primary"]
  P -->|"oplog"| S1["Secondary 1"]
  P -->|"oplog"| S2["Secondary 2"]
  S1 <-->|"heartbeats"| S2
  P -.->|"fails: the others vote"| E["New primary, usually within seconds"]
```

**How it works internally.** The primary records each change in the *oplog*. Secondaries copy and replay it. Members send heartbeats. If the primary is unreachable, the others elect a replacement, and that needs a **majority**. Hence odd numbers: with three members you may lose one; with two you may lose none.

**Three controls**

| Setting | Question it answers | Sensible choice |
| --- | --- | --- |
| Write concern | How many servers must have it before I say "saved"? | `majority` |
| Read preference | Which server do I read from? | `primary`; secondaries for reports |
| Read concern | How settled must the data be? | Default; `majority` or `snapshot` when needed |

With `w: 1`, a write can be confirmed and then lost if the primary dies before it is copied.

**Replication lag.** Secondaries are slightly behind. Read from one immediately after writing and the user's own change may be missing.

**In your code.** Use the replica-set connection string, not one host. During an election, writes fail or wait for a few seconds. The driver retries most single operations once. Handle errors that remain.

**Replication is not a backup.** `deleteMany({})` is replicated within milliseconds.

**Interview check.** Why three nodes rather than two?

---

## Lesson 13: Sharding

**In simple terms.** Split one collection across several replica sets, because one server can no longer hold or handle it.

```mermaid
flowchart TD
  A["Application"] --> M["mongos router"]
  C["Config servers<br/>which range is where"] --- M
  M --> S1["Shard 1<br/>replica set"]
  M --> S2["Shard 2<br/>replica set"]
  M --> S3["Shard 3<br/>replica set"]
```

**First try:** better indexes, better queries, a larger server, archiving old data, caching. Sharding adds servers, cost and restrictions. Most applications never need it.

**The shard key decides everything.** It should:

- have many distinct values,
- spread writes evenly, and
- appear in most queries, so that they reach **one** shard.

| Key for orders | Result |
| --- | --- |
| `createdAt` | All new writes hit one shard: a *hot shard* |
| `status` | Five values; cannot be divided |
| Hashed `_id` | Even, but "orders of a customer" asks every shard |
| `customerId, _id` | Even enough, and customer queries reach one shard |

A query without the key goes to every shard and waits for the slowest (*scatter-gather*). Unique indexes must begin with the shard key. Resharding is possible in current versions, but it is a heavy operation.

**Interview check.** Choose a shard key for chat messages. *(`conversationId` plus time. Then discuss one enormous conversation.)*

---

## Lesson 14: Connection pooling

**In simple terms.** Opening a connection is slow: network, encryption, login. A pool keeps some open and lends them out.

From [08-pool.ts](code/src/examples/08-pool.ts), ten slow queries of 100 ms:

```text
pool of 2: 10 slow queries took 600ms
pool of 10: 10 slow queries took 150ms
```

With a small pool, requests wait for a *connection*, not for the database. In a trace it looks as if the database were slow.

**The multiplication people forget**

```text
20 instances × pool of 100 = 2,000 connections
```

Each uses memory on the server, and hosted plans have limits. Rolling deployments briefly double the number of instances.

**Settings in [db.ts](code/src/lib/db.ts)**

| Option | Purpose |
| --- | --- |
| `maxPoolSize` | Upper limit per process |
| `waitQueueTimeoutMS` | Fail instead of waiting forever for a connection |
| `serverSelectionTimeoutMS` | Fail if no server is reachable |
| `socketTimeoutMS` | Stop waiting for a silent server |

**A pool that is always full usually means slow queries.** Enlarging it moves the load to the database. Fix the queries first.

**One connection per process.** Never connect inside a request handler. In AWS Lambda, create the client outside the handler so it is reused, and keep the pool small.

**Interview check.** Latency grows with traffic while database CPU stays low. What do you suspect?

---

## Lesson 15: Backups and recovery

**In simple terms.** A backup you have never restored is a hope, not a backup.

Two questions decide everything:

- **RPO** (recovery point objective): how much data may we lose? "Five minutes" rules out nightly backups.
- **RTO** (recovery time objective): how long may we be down?

| Method | RPO | Fits |
| --- | --- | --- |
| `mongodump` each night | Up to a day | Small databases, single collections |
| Storage snapshots | The interval between them | Medium and large |
| Snapshots plus oplog (point in time) | Seconds to minutes | Production; offered by Atlas on dedicated clusters |

```bash
mongodump --uri="$MONGODB_URI" --gzip --archive=shop-2026-01-31.gz
mongorestore --uri="$RESTORE_URI" --gzip --archive=shop-2026-01-31.gz --nsFrom='shop.*' --nsTo='shop_restored.*'
```

**Restore into a new place first**, as above, and copy back what you need. Restoring over production turns one problem into two.

**Rules**

1. Keep copies in another account or region, protected from deletion. Ransomware looks for backups.
2. Encrypt them. They contain all your data.
3. Practise a restore every quarter, and time it. That time is your real RTO.
4. Alert when a backup is *missing*, not only when it fails.
5. Avoid the need: no shared admin accounts, and a second person for destructive scripts.

**Interview check.** Someone deleted a collection 20 minutes ago. What do you do? *(Stop what caused it, restore to just before that moment in a new cluster, verify, copy the collection back, reconcile newer writes.)*

---

## Lesson 16: MongoDB Atlas

**In simple terms.** MongoDB run by its makers: servers, replication, upgrades, backups and monitoring as a service.

**Getting started**

1. Create a project and a free cluster in a region near your servers.
2. Under **Database Access**, create a user for the app with read and write on *one* database. Use a generated password.
3. Under **Network Access**, add your address.
4. Copy the `mongodb+srv://` string into `.env`. Encode special characters in the password.
5. Run `npm run indexes`.

**Settings that matter**

| Area | Development | Production |
| --- | --- | --- |
| Network | Your IP address | Private endpoint or VPC peering (Module 14) |
| `0.0.0.0/0` | Avoid | Never |
| Users | One | One per service, least privilege |
| Backups | Limited or none on the free tier | Continuous, with a tested restore |
| Alerts | – | CPU, connections, disk, replication lag |

**Useful features:** Performance Advisor suggests indexes from real queries. Query Profiler shows slow ones. Atlas Search and Vector Search return in Module 9.

**Trade-off.** It costs more than running a server yourself, until you count the hours for upgrades, backups and night-time failures. For most teams it is the right default. Check the pricing page before choosing a tier, as plans change.

**Common mistakes**

- Committing the connection string. If that happens, change the password at once.
- App and cluster in different regions, which adds latency to *every* query.

**Interview check.** How do you secure an Atlas cluster?

---

## Lesson 17: Performance monitoring

**In simple terms.** Find the few queries that cause most of the load, and fix those.

```mermaid
flowchart LR
  S["Users report slowness"] --> P["Profiler: slowest by total time"] --> E["explain()"] --> F["Index, rewrite or remodel"] --> V["Verify under load"]
```

**Total time matters more than single time.** A 5 ms query run 2,000 times a second costs more than a 4 s report once an hour.

| Metric | Worry when |
| --- | --- |
| Documents examined ÷ returned | Far above 1 |
| Connections | Near the limit |
| Cache use and disk reads | Working set no longer fits in memory |
| Replication lag | More than a few seconds |
| Queued operations | Sustained above zero |

**Tools:** the Atlas profiler; `db.setProfilingLevel(1, { slowms: 100 })`; `db.currentOp()` for what is running now; `$indexStats` for unused indexes. The driver can report commands to your own logs using `monitorCommands`, as [lesson-db.ts](code/src/lib/lesson-db.ts) does to count queries. Do not log the full command in production, because it contains user data.

**Protect yourself.** Set `maxTimeMS` on user-facing queries so that one bad query cannot run for minutes.

**Try it.** Enable the profiler, call the product list with several filters, and find the worst.

**Interview check.** The database is at 90% CPU. Walk me through your first 15 minutes.

---

## Official documentation

- Mongoose: [schemas](https://mongoosejs.com/docs/guide.html) · [validation](https://mongoosejs.com/docs/validation.html) · [middleware](https://mongoosejs.com/docs/middleware.html) · [populate](https://mongoosejs.com/docs/populate.html) · [transactions](https://mongoosejs.com/docs/transactions.html)
- MongoDB: [transactions](https://www.mongodb.com/docs/manual/core/transactions/) · [replication](https://www.mongodb.com/docs/manual/replication/) · [sharding](https://www.mongodb.com/docs/manual/sharding/) · [backup methods](https://www.mongodb.com/docs/manual/core/backups/) · [Atlas](https://www.mongodb.com/docs/atlas/)

[Next: database design exercises](design-exercises.md)
