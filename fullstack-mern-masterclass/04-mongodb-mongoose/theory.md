# Module 4 theory, part 1: modelling and querying

Lessons 1 to 7. [Part 2](theory-operations.md) covers Mongoose, correctness and operations. Outputs come from [code/src/examples](code/src/examples).

---

## Lesson 1: NoSQL vs SQL

**In simple terms.** A relational database stores facts in separate tables and joins them when asked. A document database stores together what is used together.

| | Relational (PostgreSQL) | Document (MongoDB) |
| --- | --- | --- |
| Shape | Fixed columns, enforced | Flexible, enforced if you add validation |
| Related data | Joins, foreign keys | Embedding, or `$lookup` |
| Multi-record transactions | Everyday tool | Supported, best kept rare |
| Unplanned questions | Very strong | Good, but modelling favours known queries |
| Scaling writes across machines | Extra tooling | Built-in sharding |

**"NoSQL" is a family**, not one thing: documents (MongoDB), key-value (Redis, DynamoDB), wide-column (Cassandra), graph (Neo4j).

**Myths worth retiring**

- *"MongoDB has no schema."* Your code always assumes one. The only question is where it is enforced.
- *"SQL does not scale."* One PostgreSQL server handles more than most companies need.
- *"MongoDB has no ACID."* Single-document writes are atomic, and multi-document transactions exist.

**How to choose**

- Data read as one unit, or with varying attributes (catalogues, content, profiles, events): documents fit well.
- Many relationships, strong constraints, ad-hoc reporting (accounting, ERP): relational fits well.
- Unsure? PostgreSQL is a safe default for business systems. This course uses MongoDB because it is the M in MERN and suits our shop's catalogue and orders.

**Interview check.** "Why MongoDB for this project?" *(Answer with access patterns, not with "it is faster".)*

---

## Lesson 2: Database architecture and documents

**In simple terms.** A server holds databases, a database holds collections, and a collection holds documents: JSON-like objects.

```mermaid
flowchart LR
  A["Node.js driver<br/>connection pool"] --> P["Primary mongod"]
  subgraph S["Inside mongod"]
    Q["Query planner"] --> C["WiredTiger cache<br/>RAM"] --> D["Data and index files"]
    C --> J["Journal<br/>for crash recovery"]
  end
  P --> Q
  P -->|"oplog"| R["Secondaries"]
```

**BSON** is a binary form of JSON with more types: `Date`, `ObjectId`, 64-bit integers, `Decimal128`, binary. Store real dates, not strings, or range queries and date operators become unreliable.

**Limits and facts that shape design**

- A document can be at most **16 MB**. Reaching even 1 MB usually means a modelling mistake.
- Locking is per document, so two users can update different documents at once.
- Speed depends mainly on whether your **working set** (the data and indexes in regular use) fits in memory.

**Choosing `_id`.** Always unique and indexed.

| Type | For | Against |
| --- | --- | --- |
| `ObjectId` (default) | 12 bytes, roughly time-ordered | Reveals creation time |
| UUID string (used here) | Created by the app, works across systems | 36 bytes in every index, random insert order |

We keep the UUIDs from Module 3 so the API does not change. For a very large collection, use `ObjectId`, binary UUIDs, or time-ordered UUIDv7.

**Common mistake.** Storing numbers as strings. `"100" < "20"` is true.

**Interview check.** What is the working set, and what happens when it exceeds memory? *(Reads go to disk, and latency rises sharply rather than gradually.)*

---

## Lesson 3: CRUD and operators

**In simple terms.** Filters say which documents. Update operators say what to change. Let the *database* make the change.

| Group | Operators |
| --- | --- |
| Compare | `$eq $ne $gt $gte $lt $lte $in $nin` |
| Combine | `$and $or $nor $not` |
| Fields | `$exists $type` |
| Arrays | `$elemMatch $all $size` |
| Update | `$set $unset $inc $min $max $setOnInsert` |
| Update arrays | `$push $pull $addToSet $slice` |

**Trap 1: arrays.** From [01-crud-operators.ts](code/src/examples/01-crud-operators.ts). User `b` gave 2 stars; user `a` gave 5:

```text
dot notation: [ 'KB-1' ]     { 'reviews.user': 'b', 'reviews.stars': 5 }
$elemMatch:   []             { reviews: { $elemMatch: { user: 'b', stars: 5 } } }
```

With dot notation, different elements may satisfy each condition. Use `$elemMatch` when one element must meet them all.

**Trap 2: `null` also matches missing fields.**

**Trap 3: `$ne` and `$nin`** match nearly everything, so indexes hardly help.

**Upserts** insert when nothing matched. Back them with a unique index, or two simultaneous upserts can both insert.

**Results tell you what happened.** `matchedCount: 0` means the document does not exist. `modifiedCount: 0` may only mean that the value was already the same.

**Security: operator injection.** If a login passes `req.body.email` straight into a filter, a client can send `{ "email": { "$ne": null } }` and match somebody. Validating that it is a *string* prevents this. That is the main reason our schemas run before any query.

**Try it.** Add a review and keep only the latest 10 in one update. *(`$push` with `$each` and `$slice`.)*

**Interview check.** When do you need `$elemMatch`?

---

## Lesson 4: Data modeling and schema design

**In simple terms.** In SQL you ask "what are my entities?" In MongoDB you ask "what will I read together, and how often does it change?"

**Embed or reference?**

```mermaid
flowchart TD
  A{"Usually read together?"} -->|"no"| R["Reference"]
  A -->|"yes"| B{"Can the list grow without limit?"}
  B -->|"yes"| R
  B -->|"no"| C{"Also used or changed on its own?"}
  C -->|"often"| R
  C -->|"rarely"| E["Embed"]
```

| | Embed | Reference |
| --- | --- | --- |
| Read | One query | Two queries, or `$lookup` |
| Write together | Atomic | Needs a transaction |
| Duplication | Possible | None |
| Example | Items in an order | Orders of a customer |

**Copying on purpose.** An order copies the product's name and price. This is not careless duplication: it is a *historical fact*. If the price rises tomorrow, the old invoice must not change. Ask of each copy, "should it change when the original does?" If yes, plan how to update it.

**Useful patterns**

| Pattern | Problem | Idea |
| --- | --- | --- |
| Extended reference | Joining only to show a name | Copy the few fields you display |
| Subset | Large documents, small views | Keep the latest 10 reviews inside, all of them elsewhere |
| Computed | The same total calculated on every read | Store `reviewCount`, update with `$inc` |
| Bucket | Millions of tiny readings | One document per device per hour, or a time-series collection |
| Schema version | Shape changes over time | Store `schemaVersion`; upgrade when read or by script |
| Attribute | Varying fields per product type | `specs: [{ k, v }]` with one index |

**Anti-patterns**

- *Unbounded arrays*: every order ID inside the customer. The document grows until it is slow, and then it fails.
- *Copying a relational design*: ten collections and `$lookup` everywhere.
- *One huge document* updated by everybody, so all writers queue for it.

**Method**

1. List the screens and jobs, and the queries behind them, with frequency.
2. Estimate sizes: how many per parent, now and in three years?
3. Embed or reference using the chart.
4. Write the indexes for the top five queries.
5. Check each write: which documents change, and must they change together?

Practise this in [design-exercises.md](design-exercises.md).

**Interview check.** Model blog posts and comments. *(Ask how many comments first. Reference them, and embed the latest few if the page shows them.)*

---

## Lesson 5: Indexes and query optimization

**In simple terms.** Without an index the database reads every document. An index is a sorted list that points to documents, like the index of a book.

**How it works internally.** Indexes are B-trees: sorted and shallow. Finding one key among a million takes a few steps. Because they are sorted, they also answer range queries and provide ready-sorted results.

**Measured**, on 50,000 documents ([02-indexes.ts](code/src/examples/02-indexes.ts)):

```text
no index                   returned=1 keys=0 docs=50000  COLLSCAN
index on sku               returned=1 keys=1 docs=1      EXPRESS_IXSCAN
equality, range, sort      returned=20 keys=8000 docs=20 FETCH < SORT < IXSCAN
equality, sort, range      returned=20 keys=25 docs=20   LIMIT < FETCH < IXSCAN
covered query              returned=50 keys=50 docs=0    PROJECTION_COVERED < IXSCAN
prefix missing             returned=5 keys=0 docs=50000  COLLSCAN
deep skip                  returned=20 keys=40020 docs=20
cursor instead of skip     returned=20 keys=20 docs=20
```

**Reading a plan.** Run `.explain('executionStats')`.

| Look at | Good sign |
| --- | --- |
| Stage | `IXSCAN`, not `COLLSCAN` |
| `SORT` stage | Absent: the index gave the order |
| `totalDocsExamined` ÷ `nReturned` | Near 1 |
| `totalKeysExamined` ÷ `nReturned` | Near 1 |

**Compound indexes: the ESR guideline.** Put fields in this order: **E**quality, **S**ort, **R**ange.

```mermaid
flowchart LR
  E["Equality<br/>category = mice"] --> S["Sort<br/>createdAt, newest first"] --> R["Range<br/>price from 2000"]
```

Lines three and four show the reason. With range first, matching prices are scattered over dates, so MongoDB reads all 8,000 keys and sorts them. With sort first, it walks from the newest and stops after 20 matches. It is a guideline: if the range matches very few documents, putting it earlier can win. Measure.

**Prefix rule.** `{ a, b, c }` serves queries on `a`, on `a, b`, and on all three. It does not serve `b` alone.

**Covered queries** need only fields in the index, so no document is read. Exclude `_id` unless it is in the index.

**Indexes cost something.** Each one slows writes and uses memory. A few well-chosen compound indexes beat one per field. Look for unused ones with `$indexStats`.

**Common mistakes**

- An index on a field with two values, alone. It filters out little. Combine it, or use a partial index.
- A leading wildcard or case-insensitive regular expression. Only a case-sensitive prefix such as `/^KB-/` uses the index well.
- Testing on 50 documents, where everything is fast.

**Try it.** Predict keys examined for `{ category: 'mice' }` sorted by price, limit 20, for both compound indexes. Then check.

**Interview check.** A query uses an index and is still slow. Give three reasons.

---

## Lesson 6: Unique, text and special indexes

**Unique indexes** are the only reliable way to prevent duplicates, because the database sees every instance of your app. Turn the error (`code: 11000`) into a 409, as [mongo-product.repository.ts](code/src/products/mongo-product.repository.ts) does. For emails, store a lower-case version. A unique compound index such as `{ productId, userId }` allows one review per user.

| Index | Use |
| --- | --- |
| Partial | Only some documents: open orders, or unique emails among active users |
| TTL | Deletes documents after a time: sessions, OTPs. Runs about once a minute, so also check expiry in code |
| Multikey | Automatic when the field is an array |
| Text | Word search |
| `2dsphere` | "Shops near me" |
| Hashed | Even distribution for sharding |

The `open_orders` index in [order.model.ts](code/src/orders/order.model.ts) is partial. After a year, finished orders are the vast majority, and it contains none of them.

**Text indexes.** From [07-text-search.ts](code/src/examples/07-text-search.ts):

```text
wireless:    [ 'Wireless mouse', 'Mouse pad' ]    ranked: name weighs more
run (stem):  [ 'Running shoes' ]                  finds word forms
mou (part):  []                                   no partial words, no typing errors
```

A collection can have only one text index. Partial words, spelling tolerance and good ranking need **Atlas Search** or a search engine (Module 9).

**What the shop does now.** `?search=` uses an escaped, case-insensitive regular expression, which reads many entries. For a few thousand products that is acceptable. The code says so in a comment, which matters as much as the choice.

**Escape user text in regular expressions.** Unescaped input changes the meaning of the search and can be made very slow on purpose.

**Building indexes in production.** Do it as a deployment step ([sync-indexes.ts](code/scripts/sync-indexes.ts)), not at startup, where every instance would try at once. MongoDB lets reads and writes continue for most of the build, but it still costs CPU and disk.

**Try it.** Allow the same SKU to be reused once a product is archived.

**Interview check.** Why is "find by email, then insert" insufficient for unique emails?

---

## Lesson 7: Aggregation and lookup

**In simple terms.** A pipeline is a series of steps. Documents flow through, and each step filters, reshapes or groups them.

```mermaid
flowchart LR
  A["$match<br/>paid orders"] --> B["$unwind<br/>one per item"] --> C["$group<br/>by category"] --> D["$sort"] --> E["$project"]
```

| Stage | SQL idea |
| --- | --- |
| `$match` | WHERE, or HAVING after a group |
| `$group` | GROUP BY |
| `$project`, `$set`, `$unset` | SELECT list |
| `$lookup` | LEFT JOIN |
| `$unwind` | One row per array element |
| `$setWindowFields` | Window functions |
| `$facet` | Several results from one input |
| `$merge`, `$out` | Save the result |

[03-aggregation.ts](code/src/examples/03-aggregation.ts) covers revenue by category, top customers, and a running total by month in the Asia/Kolkata time zone. Always choose the time zone for daily or monthly reports, or late-evening sales land on the wrong day.

**Order decides the cost**

1. `$match` first. Only stages at the start can use normal indexes.
2. `$group`, `$sort` and `$limit` before `$lookup`. Join ten customers, not a million orders.
3. Index the `foreignField` of every `$lookup`.
4. `$unwind` multiplies documents, so filter before it.

**`$lookup` or two queries?** Two simple queries are often as fast and easier to read. Use `$lookup` when you must filter or sort by the joined data. If you need it on every request, revisit the model.

**Memory.** Large groups and sorts can spill to disk and become slow. `$facet` output is one document, so the 16 MB limit applies.

**In production.** Do not calculate heavy reports live. Precompute daily totals using `$merge`, or run reports on a separate analytics node.

**Common mistake.** `$unwind` removes documents whose array is empty. Use `preserveNullAndEmptyArrays: true` to keep them.

**Try it.** Find products that were *never* sold. Compare two approaches with `explain`.

**Interview check.** This dashboard pipeline takes 20 seconds. How do you proceed?

---

## Official documentation

- [Data modeling](https://www.mongodb.com/docs/manual/data-modeling/) · [Indexes](https://www.mongodb.com/docs/manual/indexes/) · [ESR guideline](https://www.mongodb.com/docs/manual/tutorial/equality-sort-range-guideline/)
- [Query and update operators](https://www.mongodb.com/docs/manual/reference/operator/) · [Aggregation](https://www.mongodb.com/docs/manual/aggregation/) · [Explain results](https://www.mongodb.com/docs/manual/reference/explain-results/)

[Continue to part 2](theory-operations.md)
