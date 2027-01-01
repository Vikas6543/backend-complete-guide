# Module 9 theory, part 2: search, speed and failure

Lessons 12 to 20. [Part 1](theory.md) covers payments, files, messages and jobs.

---

## Lesson 12: Full-text search

**Why not `{ name: /keyboard/i }`?** A regular expression without a fixed beginning cannot use an index well, so it reads every product. It does not find "keyboards" when you search for "keyboard bag", and it cannot say which result is best.

**The inverted index.** Like the index at the end of a book: for each word, the pages.

```text
keyboard → p1, p2
quiet    → p1
bag      → p3
```

[keyword-search.ts](code/src/search/keyword-search.ts) builds one in about 50 lines, in two steps.

**1. From text to words** (*analysis*): lower case, no accents, no "the" and "of", a simple form of plural. The same must happen with documents and with the query. Most complaints about "bad search" come from this step: language, compound words, product codes such as `KB-200`.

**2. Ranking with BM25**, the standard method of Lucene, Elasticsearch and MongoDB Search. Three simple ideas:

- A rare word says more than a frequent one.
- The fifth repetition of a word adds little.
- A match in a short text is worth more than in a long one.

**Which tool?**

| Tool | Good for | Remark |
| --- | --- | --- |
| MongoDB text index | Simple search in small projects | One per collection, no spelling tolerance (Module 4) |
| MongoDB Search (Atlas) | You already use Atlas | Spelling tolerance, autocomplete, facets, no second system |
| Elasticsearch, OpenSearch | Search is a core feature, or logs | Powerful, and work to operate |
| Meilisearch, Typesense | Fast product search with little effort | Simpler, fewer options |

A query with spelling tolerance in Atlas (not run in this module):

```js
db.products.aggregate([
  { $search: { index: 'products', compound: {
      must:   [{ text: { query: 'keybord', path: ['name', 'description'], fuzzy: { maxEdits: 1 } } }],
      filter: [{ equals: { path: 'active', value: true } }] } } },
  { $limit: 20 },
])
```

**A separate search engine is a copy**, and everything from Module 7 applies: changes arrive later, and can be lost. Send them through the outbox, and be able to rebuild the whole index from the database. Build the new one under a new name, then switch.

**Do not forget permissions.** Filter by what the user may see *in the query*, not afterwards. Otherwise page one has three results, and the count reveals hidden ones.

**Interview check.** How do you keep Elasticsearch in step with MongoDB?

---

## Lesson 13: Vector search

**The problem.** A customer types "keep my notebook dry in the rain". No product contains these words, but a waterproof laptop bag is exactly right.

**The idea.** A machine-learning model turns text into a list of numbers, an *embedding*. Texts with similar meaning get similar numbers. So searching becomes: which points are closest?

[04-search.ts](code/src/examples/04-search.ts) uses three invented numbers, so that you can follow the calculation by hand:

```text
"mechanical keyboard"
  by word:    p2 2.21, p1 0.86
  by meaning: p2 1.00, p1 0.87
  combined:   p2, p1
"keep my notebook dry in the rain"
  by word:    p4 1.23
  by meaning: p3 1.00, p4 0.98
  combined:   p4, p3
```

In the second query, word search finds only the backpack, because of the word "rain". The waterproof laptop bag, `p3`, is found only by meaning.

**Cosine similarity** measures the angle between two vectors: 1 means the same direction.

**Neither is better. Combine them** (*hybrid search*):

| | Words | Meaning |
| --- | --- | --- |
| `KB-200`, names, error codes | Good | Poor |
| "something against back pain" | Poor | Good |
| Can you explain the result? | Yes | Hardly |

Their scores have different units, so do not add them. *Reciprocal rank fusion* uses only the positions: 1/(60 + place), added up over all lists.

**Scale.** Comparing with each document is exact, and fine up to some ten thousand. Beyond that, databases use an approximate index (HNSW), which misses a few results but is far faster. MongoDB Atlas, PostgreSQL with `pgvector`, and Redis offer this. A separate vector database is rarely needed at the beginning.

**Practical points**

- Vectors of different models cannot be compared. If you change the model, calculate *all* of them again. Store the model's name with each vector.
- Cut long texts into pieces of a few hundred words.
- Create embeddings in a background job.
- **RAG** (retrieval-augmented generation) means: find suitable pieces, and give them to a language model as a source. Its quality depends mainly on the search. Check permissions here too, or the assistant will quote documents the user may not see.

**Measure.** Collect 50 real queries with the results you would expect. Without that, every change is a feeling.

**Interview check.** When does vector search give worse results than keyword search?

---

## Lesson 14: API performance

**Measure first, then change the biggest part.** Where does the time go? Usually: database, other services, far behind them your own code. Module 2 showed how to profile, and Module 16 adds tracing.

**Look at percentiles, not averages.** If p50 is 40 ms and p99 is 3 s, one request in a hundred is terrible. A page that makes 30 requests meets this case on every fourth visit.

**The usual causes, by frequency**

| Cause | Solution |
| --- | --- |
| Missing index | Module 4 |
| N+1 queries | One query for all |
| Calls one after another | `Promise.all`, if they are independent |
| Too much data | Choose fields, limit pages |
| Work that could happen later | Queue |
| Same result again and again | Cache (Module 7) |
| No compression, no HTTP/2, no CDN | Infrastructure |
| CPU work in the event loop | Worker |

**N+1** is the classic: one query for 200 orders, then one for each customer. From [01-n-plus-one.ts](code/src/examples/01-n-plus-one.ts):

```text
one query per order        202 queries   86.0 ms
batch loader               4 queries     2.8 ms
$lookup                    2 queries     4.7 ms
```

(The counts include follow-up requests, because MongoDB sends large results in parts.) This was measured on *one* computer. With a database in another data centre, each query costs perhaps a millisecond or more, and 200 of them cost 200 times that.

A **batch loader** ([batch-loader.ts](code/src/performance/batch-loader.ts)) collects single look-ups and sends them together. It is standard in GraphQL servers. Create it *per request*, since it remembers results.

**Design the answer for the screen.** One endpoint that returns what the page needs is often worth more than any tuning.

**Interview check.** An endpoint needs 2 seconds. Describe your steps in order.

---

## Lesson 15: Database optimization

Module 4 covered indexes and `explain()`. Here are the next steps.

**Deep pages.** `skip(90000)` reads and throws away 90,000 entries. From [02-deep-pages.ts](code/src/examples/02-deep-pages.ts), with 100,000 products:

```text
page 1:                      1.4 ms
page 4501 with skip:         68.2 ms
page 4501 after the last one: 1.0 ms
```

The third line starts after the last item seen (*keyset pagination*, Module 3). It needs a unique field at the end of the sort order, here `_id`.

**A checklist for slow queries**

1. How many documents are examined for each one returned? The ideal is 1.
2. Does the index follow the rule *equality, sort, range*?
3. Do you load fields that nobody uses?
4. Can you calculate once when writing, instead of with each reading? An order count on the customer instead of counting each time.
5. Does the work belong in a separate analytics copy? Reports on the primary slow down checkout.

**Only then** think about larger servers, read replicas (watch out for old data), archiving old records, and at the very end sharding.

**Indexes cost.** Each one slows down writes and uses memory. Remove those nobody uses: `$indexStats` shows them.

**Interview check.** Reading is slow, and the query already uses an index. What now?

---

## Lesson 16: Concurrency

**In simple terms.** Two people do something at the same moment. Code that is right for one may be wrong for two. Node.js has one thread, but between two `await`s, everything can change. And there are several servers.

From [03-last-item.ts](code/src/examples/03-last-item.ts): 50 customers want the last 10 pieces:

```text
read, then write               sold 50 of 10, stock says 9
condition in the update        sold 10 of 10, stock says 0
version number, with retries   sold 10 of 10, stock says 0
conflicts that had to be repeated: 249
```

The first version sold 50 pieces of 10, *and* the stock still says 9. All tests with one user pass.

| Tool | Use it for | Price |
| --- | --- | --- |
| Condition in the update | Counters, state changes. **Try this first** | – |
| Unique index | "Only once" | – |
| Version number (*optimistic*) | Forms edited by people; conflicts are rare | Retries: 249 above |
| Transaction | Several documents | Slower, conflicts |
| Queue with one worker | Very busy single things | Delay |
| Lock in Redis | Avoiding double *work* | No guarantee (Module 7) |

**How to find such bugs.** Look for the pattern *read → decide → write* and ask "what if another one comes in between?". Then write a test with `Promise.all`.

**Interview check.** Two administrators edit the same product. The second overwrites the first. What do you suggest? *(Send the version along, answer 409, and show the differences.)*

---

## Lesson 17: Distributed systems fundamentals

**In simple terms.** As soon as two computers work together, some certainties are gone. These are wrong: "the network is reliable", "an answer comes immediately", "all clocks agree".

**1. Partial failure.** One part fails while the rest works. From outside, "broken", "slow" and "answer lost" look the same.

**2. CAP.** If the connection between two halves breaks (*partition*), you must choose:

- **Consistency:** refuse requests that could be wrong.
- **Availability:** answer, perhaps with old data.

You do not choose "two of three". Partitions happen, whether you like it or not. And the choice can differ per function: the product page stays available, the stock booking stays consistent. Without a partition there is another choice: fast, or guaranteed up to date (this extension is called PACELC).

**3. Kinds of consistency**

| Name | Promise | Example |
| --- | --- | --- |
| Strong | Everyone sees the newest value | Reading from the primary with majority |
| Read your own writes | *You* see your change | After saving, read from the primary |
| Eventual | Some time later, all agree | Search index, cache, replicas |

**4. Majority (*quorum*).** With three copies, two must agree. Two different majorities always share a member, so there can never be two primaries. This is why replica sets have an odd number of voting members, and why two members are no better than one for this purpose.

**5. Time.** Clocks differ by milliseconds to seconds. Never decide "who was first" by comparing the times of two servers. Use a counter in one place, as in Modules 7 and 8.

**6. Delivery.** At most once (may be lost) or at least once (may be repeated). "Exactly once" is at least once plus an idempotent receiver.

**Interview check.** Explain CAP with an example from an online shop.

---

## Lesson 18: Fault tolerance

**In simple terms.** Failures will happen. The goal is that a small failure stays small.

**For each dependency, answer three questions:**

| Dependency | If it is down? | How do we notice? |
| --- | --- | --- |
| Reviews | Page without reviews | Share of incomplete pages |
| Redis cache | Ask the database, limited | Error counter |
| Email | Queue waits | Oldest waiting entry |
| Razorpay | "Payment is not possible at the moment, your order is saved" | Circuit breaker opens |
| MongoDB | Nothing works. So: replica set, backups | Health check |

**The tools, from the outside in** ([http-client.ts](code/src/resilience/http-client.ts)):

```mermaid
flowchart LR
  A[Our code] --> B["Bulkhead<br/>at most 20 at once"] --> C["Retry<br/>at most 3"] --> D["Circuit breaker<br/>is it alive at all?"] --> E["Timeout<br/>5 s per attempt"] --> F[Service]
```

The order has a reason. Each *attempt* passes the breaker, so it sees every failure. And when it opens, the retry stops immediately.

**The bulkhead** ([bulkhead.ts](code/src/resilience/bulkhead.ts)) is named after the walls in a ship. If the SMS provider becomes slow, its calls fill only their own compartment of 20 places. Without it, thousands of waiting requests use up memory and connections until login fails as well.

**When overloaded, refuse early.** A fast 503 is better than an answer after 30 seconds, when the customer has already left. This is *load shedding*.

**Two kinds of error in the code.** `HttpError`: the service said no. `NoAnswerError`: we do not know. Most libraries mix them up, but the next step depends on exactly this difference.

**Interview check.** A slow dependency is more dangerous than a dead one. Why? *(A dead one fails at once. A slow one holds on to your resources.)*

---

## Lesson 19: Retries

[retry.ts](code/src/resilience/retry.ts) answers five questions:

**1. What is worth repeating?**

| Repeat | Do not repeat |
| --- | --- |
| No answer, 500, 502, 503, 504: *if the call is repeatable* | 400, 401, 403, 404, 422 |
| 429, after the given waiting time | POST without an idempotency key, when the outcome is unknown |

**2. How long to wait?** Longer each time: 200, 400, 800 ms. And *random* between 0 and that value (*full jitter*). Otherwise everybody who failed together returns together.

**3. How often?** Two or three times inside a request, since a person is waiting. In a background job, many times over hours.

**4. What if the service asks for a pause?** Respect `Retry-After`.

**5. What if everything fails?** Then retries triple the load on a service that is already struggling. A **retry budget** allows retries for only about 10% of all requests. In the test, 100 failing requests cause at most 115 calls instead of 300.

**Only one layer should retry.** Browser, gateway and service with three attempts each make 27 calls for one click.

**Try it.** Pass `repeatable: true` for the refund, but remove the idempotency header. Which test fails, and what would happen in reality?

**Interview check.** Why is exponential backoff without jitter not enough?

---

## Lesson 20: Circuit breakers

**In simple terms.** The fuse at home. When too much goes wrong, it interrupts, so that nothing burns. After a while you try whether it holds.

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Open: half of the last 20 calls failed
  Open --> HalfOpen: after 10 seconds
  HalfOpen --> Closed: trial succeeded
  HalfOpen --> Open: trial failed
```

**It helps both sides.** You answer immediately instead of waiting 5 seconds for a timeout. The other service gets time to recover.

**Details in** [circuit-breaker.ts](code/src/resilience/circuit-breaker.ts):

- **A 404 is not a failure.** The service is healthy and says that there is nothing. If you count it, a few wrong links switch off the whole service.
- **One trial, not a rush.** In the half-open state exactly one call goes through.
- **Late answers do not count.** A call from before the change may end after it. It says nothing about the present.
- **One breaker per service**, not per request and not one for everything.
- It lives in the memory of each server. That is fine: each one learns by itself within seconds.

**What does the user see while it is open?** Decide that first. A breaker without a plan B only turns slow errors into fast ones. That is already useful, but a stored value, a queue, or an honest message is better.

**Every change of state is an event for monitoring.** An open breaker at the payment provider should wake somebody up.

**Ready-made:** the package `opossum` in Node.js, or a service mesh such as Istio, which does it outside of your code.

**Interview check.** What is the difference between a timeout, a retry and a circuit breaker, and why do you need all three?

[Next: practical examples](practical-examples.md)
