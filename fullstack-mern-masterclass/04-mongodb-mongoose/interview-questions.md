# Module 4: interview questions

Data questions decide many senior interviews. Ask about volume and access patterns before you answer a design question.

## Beginner

<details><summary>1. SQL or NoSQL?</summary>

Relational databases suit highly connected data, strong constraints and unplanned queries. Document databases suit data read as a unit with flexible attributes. Choose by access patterns, consistency needs and team experience, not by fashion or general speed claims.
</details>

<details><summary>2. What is an index and what does it cost?</summary>

A sorted structure, a B-tree, that points to documents, so the database need not read them all. It costs memory and disk, and work on each write.
</details>

<details><summary>3. Embed or reference?</summary>

Embed when data is read together, bounded in size and owned by the parent. Reference when it grows without limit, is shared, or changes on its own.
</details>

<details><summary>4. What does <code>lean()</code> do?</summary>

It returns plain objects instead of Mongoose documents: faster and lighter, but without <code>save()</code>, virtuals and getters.
</details>

<details><summary>5. How do <code>$set</code> and replacing a document differ?</summary>

<code>$set</code> changes the named fields only. A replacement removes every field you did not include.
</details>

## Intermediate

<details><summary>6. Explain the ESR guideline.</summary>

In a compound index, put equality fields first, then sort fields, then range fields. The index can then deliver results already sorted and stop at the limit. It is a guideline; a very selective range can justify another order, so verify with <code>explain</code>.
</details>

<details><summary>7. What do you read in <code>explain('executionStats')</code>?</summary>

The stages (index scan or full scan), whether there is a separate sort, and keys and documents examined compared with returned. A ratio near one is good.
</details>

<details><summary>8. <code>populate</code> or <code>$lookup</code>?</summary>

<code>populate</code> is Mongoose sending a second query and merging in Node.js. <code>$lookup</code> joins in the database, so you can filter and sort by joined fields. For a simple display either works. If you need one constantly, reconsider the model.
</details>

<details><summary>9. Why might a <code>pre('save')</code> hook not run?</summary>

<code>updateOne</code>, <code>findOneAndUpdate</code>, <code>insertMany</code> and <code>bulkWrite</code> bypass it. Relying on such a hook to hash passwords is dangerous.
</details>

<details><summary>10. How do you guarantee unique emails?</summary>

A unique index on a normalised email, handling error 11000. A query before the insert is only a courtesy for the user interface.
</details>

<details><summary>11. What is a write concern?</summary>

How many members must confirm a write before it is acknowledged. <code>majority</code> means that it survives a failover. <code>w: 1</code> is faster, but the write can be rolled back.
</details>

## Advanced

<details><summary>12. When does MongoDB need a multi-document transaction?</summary>

When an invariant covers several documents and cannot be modelled into one, such as orders and stock. Costs: conflicts and retries, more work for the server, and a time limit. Callbacks must be repeatable and free of outside effects.
</details>

<details><summary>13. Choose a shard key for a multi-tenant app.</summary>

Start with <code>tenantId</code> so that queries reach one shard, and add a second field with many values, such as <code>_id</code>, so a large tenant can be split. Discuss uneven tenants, hot shards, and why a date alone is poor.
</details>

<details><summary>14. Read-your-own-writes is failing after enabling secondary reads. Explain.</summary>

Secondaries lag. Read from the primary after writing, or use a causally consistent session with majority concerns. Keep secondary reads for data where slight delay is acceptable.
</details>

<details><summary>15. How do you rename a field with no downtime?</summary>

Expand and contract: write both, backfill in batches, switch reads, stop writing the old one, remove it. Every step works with the previous version of the code, so any step can be rolled back.
</details>

<details><summary>16. How do you publish an event reliably after saving?</summary>

Two systems cannot share a transaction. Store the event in an outbox collection within the same transaction, and have a relay publish it with retries. Change streams are an alternative. Consumers must tolerate duplicates.
</details>

## Scenario-based

<details><summary>17. A flash sale: 10,000 people, 100 items.</summary>

A conditional <code>$inc</code> guarantees correctness, but all requests compete for one document. Reduce the load before it: a queue or waiting room, Redis tokens for the first 100, short reservations with expiry, and idempotency keys. The database remains the final authority. State clearly what a customer sees when payment fails.
</details>

<details><summary>18. The order list is fast for most customers but takes 12 seconds for one.</summary>

Compare that customer's volume and parameters. Probably no matching index, a deep skip, or huge documents. Use <code>explain</code> with that customer's ID, because plans depend on values. Then add the index, or move to cursors.
</details>

<details><summary>19. Someone ran <code>deleteMany({})</code> on production.</summary>

Stop writes that make it worse, and tell people. Restore to a moment before the deletion in a separate cluster, verify, copy back, and reconcile newer writes. Then remove the possibility: least privilege, reviewed scripts, no direct production shells.
</details>

## Debugging

<details><summary>20. Duplicates exist although the schema has <code>unique: true</code>.</summary>

The index was never created: <code>autoIndex</code> was off, or the build failed because duplicates already existed. Check <code>getIndexes()</code>, clean the data, and create it in a deployment step.
</details>

<details><summary>21. What is wrong here?</summary>

```ts
await session.withTransaction(async () => {
  await Orders.create([order], { session });
  await Products.updateOne({ _id }, { $inc: { stock: -1 } });
});
```

The second operation has no <code>{ session }</code>, so it is not part of the transaction. If the transaction aborts, stock is still reduced; if it is retried, stock falls twice. Stock can also go below zero.
</details>

<details><summary>22. The app cannot connect to Atlas from production, but works locally.</summary>

Usually network access: the server's outgoing address is not allowed. Then DNS for <code>mongodb+srv</code>, unencoded characters in the password, or a wrong secret. Read the server-selection error, which lists the reason for each host.
</details>

<details><summary>23. Memory grows while exporting a collection.</summary>

<code>find()</code> loaded everything into an array. Iterate a cursor, use <code>lean()</code>, and send through a stream so that a slow client applies backpressure.
</details>

## Coding

| Task | Time | Reference |
| --- | --- | --- |
| Reduce stock without overselling | 15 min | [order.store.ts](code/src/orders/order.store.ts) |
| Cursor paging with a tie-breaker | 25 min | [mongo-product.repository.ts](code/src/products/mongo-product.repository.ts) |
| Revenue by month and category | 25 min | [03-aggregation.ts](code/src/examples/03-aggregation.ts) |
| Transfer money between accounts | 25 min | [04-transactions.ts](code/src/examples/04-transactions.ts) |

## Architecture

<details><summary>24. Design the data model for an online shop.</summary>

Products with an attribute pattern; orders with embedded, copied items; customers with a few embedded addresses; carts with a TTL; inventory separate if it changes much more often than the catalogue. Give the top queries and their indexes. Discuss stock reservation, price history, and archiving. The notes in [design-exercises.md](design-exercises.md) give further practice.
</details>

<details><summary>25. The primary is at 85% CPU and traffic doubles each year. What is your plan?</summary>

In order: find and fix the most expensive queries; remove unused indexes; cache hot reads; move reports to a secondary or a warehouse; archive old data; enlarge the server; and only then shard, with a key chosen from real query patterns. Give each step an expected gain, so the decision to stop is based on numbers.
</details>

[Back to the module](README.md) · [Track your progress](../PROGRESS.md)
