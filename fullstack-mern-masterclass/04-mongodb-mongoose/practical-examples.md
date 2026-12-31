# Module 4: practical examples

Run from [code/](code). Every example creates its own temporary database.

| Command | Question to answer first |
| --- | --- |
| `npm run ex src/examples/01-crud-operators.ts` | Why does dot notation find KB-1? |
| `npm run ex src/examples/02-indexes.ts` | Which line reads the most keys, and why? |
| `npm run ex src/examples/03-aggregation.ts` | Why does `$limit` come before `$lookup`? |
| `npm run ex src/examples/04-transactions.ts` | Why does the callback run more than 10 times? |
| `npm run ex src/examples/05-mongoose.ts` | Which operations skip hooks? |
| `npm run ex src/examples/06-concurrency.ts` | How many of 10 sales are lost? |
| `npm run ex src/examples/07-text-search.ts` | Why does "mou" find nothing? |
| `npm run ex src/examples/08-pool.ts` | What does a request wait for with a pool of 2? |

## Walkthrough 1: replacing the storage

Module 3 promised that the service would not notice a new database. What changed:

| File | Change |
| --- | --- |
| `product.service.ts`, `product.routes.ts` | None |
| [mongo-product.repository.ts](code/src/products/mongo-product.repository.ts) | New: implements the same interface |
| [server.ts](code/src/server.ts) | Connects first, closes the database last |
| [app.ts](code/src/app.ts) | `/readyz` also reports the database |

The API tests from Module 3 run again with only their setup changed. In addition, [repository.test.ts](code/test/repository.test.ts) runs one *contract test* against both implementations. Without it, the in-memory version would slowly drift from the real one, and tests using it would prove nothing.

It also checks the query plans. If somebody removes an index, a test fails instead of production slowing down.

## Walkthrough 2: placing an order

```mermaid
sequenceDiagram
  participant S as OrderStore
  participant P as products
  participant O as orders
  S->>S: validate lines
  S->>P: begin transaction
  loop each line
    S->>P: update where stock is enough, reduce it
    alt no match
      P-->>S: null
      S->>P: abort: all stock returns
    end
  end
  S->>O: insert order with copied prices
  S->>P: commit with majority
  Note over S,O: On a write conflict, everything after "begin" repeats
```

Compare it with your own solution from Module 3:

1. The stock check is *in the filter*, not in an `if`.
2. The price comes from the database, never from the client.
3. The order ID is created outside the callback, so a repeated attempt uses the same one.
4. No email is sent here. It would be sent again on a retry.

**What is missing?** If the client loses the connection after the commit and sends the request again, there are two orders. That requires an idempotency key (Module 9).

## Walkthrough 3: cursor paging in MongoDB

```ts
{ createdAt: { $lte: at }, $or: [{ createdAt: { $lt: at } }, { _id: { $lt: id } }] }
```

In words: older than the last item, or the same time with a smaller ID. The outer `$lte` is logically unnecessary, but it gives the planner one clear range to start from in the index `{ createdAt: -1, _id: -1 }`.

[Next: exercises](exercises.md)
