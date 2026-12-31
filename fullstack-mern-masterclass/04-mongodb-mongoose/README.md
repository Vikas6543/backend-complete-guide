# Module 4: MongoDB and Mongoose – Database Engineering

> **Status: written.** All code in `code/` is type-checked and has been run on a real MongoDB 8.3 replica set with Mongoose 9.

- **Phase:** 2 (Data and identity)
- **Estimated time:** 35 hours
- **Prerequisites:** Module 3

Most slow or incorrect backends are slow or incorrect *in their data layer*. This module teaches you to design data around the questions your application asks, to prove that queries are fast, and to keep data correct when many people act at once.

## Outcomes

1. Choose between MongoDB and a relational database, and defend the choice.
2. Model data from access patterns.
3. Read an `explain()` plan and design the index a query needs.
4. Write aggregation pipelines for reports.
5. Prevent lost updates and overselling.
6. Use Mongoose knowing what it does and does not do for you.
7. Explain replication, sharding, backup and monitoring in production terms.

## Lessons

| # | Lesson | Code |
| --- | --- | --- |
| 1 | [NoSQL vs SQL](theory.md#lesson-1-nosql-vs-sql) | – |
| 2 | [Database architecture and documents](theory.md#lesson-2-database-architecture-and-documents) | – |
| 3 | [CRUD and operators](theory.md#lesson-3-crud-and-operators) | [01](code/src/examples/01-crud-operators.ts) |
| 4 | [Data modeling and schema design](theory.md#lesson-4-data-modeling-and-schema-design) | [order.model.ts](code/src/orders/order.model.ts) |
| 5 | [Indexes and query optimization](theory.md#lesson-5-indexes-and-query-optimization) | [02](code/src/examples/02-indexes.ts) |
| 6 | [Unique, text and special indexes](theory.md#lesson-6-unique-text-and-special-indexes) | [07](code/src/examples/07-text-search.ts) |
| 7 | [Aggregation and lookup](theory.md#lesson-7-aggregation-and-lookup) | [03](code/src/examples/03-aggregation.ts) |
| 8 | [Mongoose schemas, models and validation](theory-operations.md#lesson-8-mongoose-schemas-models-and-validation) | [05](code/src/examples/05-mongoose.ts), [product.model.ts](code/src/products/product.model.ts) |
| 9 | [Hooks and population](theory-operations.md#lesson-9-hooks-and-population) | [05](code/src/examples/05-mongoose.ts) |
| 10 | [Concurrency](theory-operations.md#lesson-10-concurrency) | [06](code/src/examples/06-concurrency.ts) |
| 11 | [Transactions](theory-operations.md#lesson-11-transactions) | [04](code/src/examples/04-transactions.ts), [order.store.ts](code/src/orders/order.store.ts) |
| 12 | [Replica sets](theory-operations.md#lesson-12-replica-sets) | – |
| 13 | [Sharding](theory-operations.md#lesson-13-sharding) | – |
| 14 | [Connection pooling](theory-operations.md#lesson-14-connection-pooling) | [08](code/src/examples/08-pool.ts), [db.ts](code/src/lib/db.ts) |
| 15 | [Backups and recovery](theory-operations.md#lesson-15-backups-and-recovery) | – |
| 16 | [MongoDB Atlas](theory-operations.md#lesson-16-mongodb-atlas) | – |
| 17 | [Performance monitoring](theory-operations.md#lesson-17-performance-monitoring) | [08](code/src/examples/08-pool.ts) |

Then: [database design exercises](design-exercises.md) → [practical examples](practical-examples.md) → [exercises](exercises.md) → [best practices](best-practices.md) → [production guide](production-guide.md) → [interview questions](interview-questions.md)

## Setup: no database installation needed

```bash
cd code
npm install
npm test
npm run ex src/examples/02-indexes.ts
```

Tests and examples start a temporary, real MongoDB server on your machine. The first run downloads it and can take a few minutes; later runs start in about a second.

To run the API, use two terminals:

```bash
npm run db                 # terminal 1: MongoDB on port 27018, data is temporary
```

```bash
cp .env.example .env       # terminal 2. PowerShell: Copy-Item .env.example .env
npm run indexes
npm run dev
```

If npm reports the wrong Node.js version, see [Troubleshooting](../01-javascript-typescript/README.md#troubleshooting), or run directly:

```bash
node scripts/dev-db.mjs
node --env-file=.env --import tsx scripts/sync-indexes.ts
node --env-file=.env --import tsx src/server.ts
```

**Using Atlas instead?** Put your connection string in `.env` and nowhere else. The file is ignored by Git.

## Before Module 5

You are ready when you can explain why `{ category, createdAt, price }` beats `{ category, price, createdAt }` for a sorted, filtered list, and why checking stock before reducing it is a bug. Module 5 adds users, sessions and permissions to this API.

[Previous: Module 3](../03-expressjs/README.md) · [Next: Module 5](../05-authentication-authorization/README.md) · [Roadmap](../ROADMAP.md)
