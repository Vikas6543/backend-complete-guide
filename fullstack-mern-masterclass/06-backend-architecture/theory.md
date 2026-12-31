# Module 6 theory, part 1: architecture and communication

Lessons 1 to 12. [Part 2](theory-patterns.md) covers SOLID and the design patterns used inside the code.

Architecture is the set of decisions that are expensive to change later. Every style below solves one problem and creates another. An engineer who can only list the advantages of a style has not used it in production.

Two words appear in every lesson:

- **Coupling:** how much of B you must change when A changes. Keep it low *between* modules.
- **Cohesion:** how well the things inside one module belong together. Keep it high.

---

## Lesson 1: MVC

**In simple terms.** Split the code by its role. The **Model** is the data and its rules. The **View** is what the user sees. The **Controller** receives the request and connects the two.

```mermaid
flowchart LR
  Client -->|request| R[Route] --> C[Controller] --> M[Model] --> DB[(Database)]
  C -->|JSON| Client
```

In a JSON API the view is only the shape of the response, and React draws the screen. So most Express projects called "MVC" have routes, controllers and Mongoose models.

**The problem.** MVC does not say where *business rules* go. They end up in controllers:

```ts
router.post('/orders', async (req, res) => {
  const product = await Product.findById(req.body.productId);
  if (product.stock < req.body.quantity) return res.status(409).json({ error: 'No stock' });
  product.stock -= req.body.quantity;                    // rule, race condition
  await product.save();
  const order = await Order.create({ ...req.body });     // rule
  await mailer.send(req.user.email, 'Thank you');        // side effect
  res.status(201).json(order);
});
```

A scheduled job that also creates orders cannot reuse this, because it has no `req` and `res`. A test needs HTTP, a database and a mail server.

**When to use it.** Small APIs that mostly read and write records, internal tools, prototypes.

**When to move on.** When the same rule appears in two controllers.

**Interview check.** What is the "fat controller" problem, and what is the first step to fix it? *(Move the rules into a service that knows nothing about HTTP.)*

---

## Lesson 2: Layered architecture

**In simple terms.** Horizontal layers, where each one only calls the layer below it.

```mermaid
flowchart TB
  P["Presentation<br/>routes, controllers, validation"] --> S["Business<br/>services"] --> D["Data access<br/>repositories"] --> DB[(MongoDB)]
```

| Layer | Knows about | Must not know about |
| --- | --- | --- |
| Presentation | HTTP, status codes, input format | Queries |
| Business | Rules, order of steps | `req`, `res`, status codes |
| Data access | Collections, indexes, queries | Business rules |

You used this in Modules 3 to 5.

**Advantages.** Easy to explain, easy to find things, and services can be tested and reused.

**Disadvantages**

- The business layer still depends *downwards* on the database. If a service returns Mongoose documents, a schema change reaches your controllers.
- Folders like `controllers/`, `services/` and `models/` spread one feature over the whole project. With 40 features, every change touches five distant folders. Prefer folders per feature, with layers inside.
- Pass-through layers: a service whose methods only call the repository. That is acceptable when there is no rule yet, but do not add *more* empty layers.

**When to use it.** The sensible default for most APIs.

**Interview check.** A controller calls the repository directly for a simple read. Is that wrong? *(It is a team decision. "Always through the service" costs a line and keeps one place for access rules. What matters is being consistent.)*

---

## Lesson 3: Clean architecture

**In simple terms.** Turn the database arrow around. Business rules sit in the centre and depend on nothing. The database, HTTP and payment provider are details that plug in from outside. *Hexagonal* and *onion* architecture are the same idea with other names.

```mermaid
flowchart LR
  subgraph Orders module
    direction LR
    I["Infrastructure<br/>MongoOrderRepository"] --> A["Application<br/>OrderService, ports"] --> D["Domain<br/>Order"]
  end
```

**The dependency rule:** imports point inwards only.

| Layer | Contains | In our code |
| --- | --- | --- |
| Domain | Rules that are true without a computer | [order.ts](code/src/shop/orders/domain/order.ts) |
| Application | Steps of a use case, and *ports* (interfaces it needs) | [order.service.ts](code/src/shop/orders/application/order.service.ts), [ports.ts](code/src/shop/orders/application/ports.ts) |
| Infrastructure | *Adapters* that fulfil the ports | [mongo-order.repository.ts](code/src/shop/orders/infrastructure/mongo-order.repository.ts) |

**How can the service save an order without importing the repository?** The service declares an interface, `OrderRepository`, in its own words. The MongoDB class implements it. At run time the call goes outwards, but in the source code the import goes inwards. This is *dependency inversion*.

**What it gives you.** The rule "a confirmed order cannot be cancelled" is tested without any setup. The same shop runs in memory or on MongoDB by changing one argument, and [repository.test.ts](code/test/repository.test.ts) proves it.

**What it costs.** More files, and mapping between `Order` and the stored document. For a module that only stores and returns data, that is waste. Look at [catalog/index.ts](code/src/shop/catalog/index.ts): no rules, so one file and no layers.

**Common mistakes**

- Applying it everywhere "for consistency". Use it where the rules are complicated.
- An *anemic* domain: an `Order` with only fields, while every rule lives in the service.
- Saying "so we can change the database later" as the main reason. That is rare. Testability and readable rules are the daily benefits.

**Rules need enforcement.** Without a check, somebody imports a model directly during a busy week, and the diagram becomes fiction. [boundaries.ts](code/src/boundaries.ts) reads the imports, and a test fails on a violation. In a real project use [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) or ESLint import rules.

**Try it.** Add `import type { Order } from '../orders/domain/order.ts';` to `payments/index.ts` and run `npm test`.

**Interview check.** What is the difference between layered and clean architecture? *(The direction of the dependency between business code and database.)*

---

## Lesson 4: Modular monolith

**In simple terms.** One application, one deployment, but divided inside into modules with strict borders. It is like one building with separate flats: you use the front door, not a hole in the wall.

```mermaid
flowchart LR
  subgraph One process
    O[Orders] -->|getProducts| C[Catalog]
    O -->|reserve| I[Inventory]
    O -.->|order.placed| P[Payments]
    P -.->|payment.succeeded| O
    O -.->|order.confirmed| N[Notifications]
    O -.->|order.cancelled| I
  end
```

Solid arrows are direct calls: the caller needs the answer now. Dashed arrows are events: the sender does not care who listens.

**The rules**

1. A module has one public entry, `index.ts`. Everything else is private.
2. **A module owns its data.** Orders never reads the inventory collection. It asks the inventory module.
3. Modules exchange plain data and IDs, not database documents.
4. No circular calls. Orders and payments need each other, so one direction uses events.
5. `shared/` stays small and depends on no module. It is where borders usually start to fail.

**Where do you draw the borders?** By business ability (orders, payments), not by technical type (controllers, helpers). A good sign: a normal feature changes one or two modules. In domain-driven design, such an area with its own language is a *bounded context*. "Product" means description and photos to the catalog, but weight and shelf to the warehouse. Two small models are better than one with 60 fields.

**Note the snapshot.** An order stores the product's name and price as they were at that moment. That is correct for the business, since a later price change must not alter old orders. It also removes a dependency.

**When to use it.** The best starting point for nearly every new product with one to several teams. You get simple deployment, real transactions, and borders that let you extract a service later. Martin Fowler describes this reasoning in [MonolithFirst](https://martinfowler.com/bliki/MonolithFirst.html).

**Limits.** All modules are deployed together, a memory leak in one stops all, and all share one technology and one scaling setting. You can still run the same code as separate processes, for example web and worker.

**Try it.** Run `npm run ex src/shop/demo.ts`, then follow one order through the modules in [compose.ts](code/src/shop/compose.ts).

**Interview check.** How do you stop a monolith from becoming a "big ball of mud"?

---

## Lesson 5: Microservices

**In simple terms.** Each business area becomes its own application, with its own database and its own deployment. They talk over the network.

```mermaid
flowchart TB
  C[Clients] --> G[API gateway]
  G --> O[Order service] & K[Catalog service] & U[User service]
  O --> OD[(Orders DB)]
  K --> KD[(Catalog DB)]
  U --> UD[(Users DB)]
  O -.-> B{{Message broker}}
  B -.-> P[Payment service] & N[Notification service]
```

**What you really buy:** *independent deployment by independent teams*. Different scaling and technology per service are smaller, secondary benefits.

**What you pay**

| In a monolith | In microservices |
| --- | --- |
| Function call: does not get lost | Network call: slow, fails, or succeeds without you knowing |
| One transaction | No shared transaction. Sagas and eventual consistency |
| One `$lookup` | Combine calls, or keep copies of data |
| One log, one stack trace | Distributed tracing (Module 16) |
| Rename with the editor | Versioned contracts; old and new run together |
| Start one app | Start twelve, or fake them |

**Availability multiplies.** If a request needs five services in a row and each is available 99.9% of the time, the result is about 99.5%: roughly 3.6 hours of failure per month instead of 43 minutes.

**The saga.** An order touches stock and payment, and there is no common transaction. So each step commits on its own, and each has a *compensation* that reverses it in business terms:

```mermaid
sequenceDiagram
  participant O as Orders
  participant I as Inventory
  participant P as Payments
  O->>I: reserve stock
  I-->>O: reserved
  O->>P: order.placed
  P-->>O: payment.failed
  O->>O: cancel the order
  O->>I: order.cancelled: release stock
```

- **Choreography:** services react to each other's events, as in our shop. Little coupling, but nobody sees the whole process.
- **Orchestration:** one component tells each service what to do. The process is readable in one place. Prefer it from about four steps upwards.

**The distributed monolith** is the worst outcome: separate services that must be deployed together, or share one database. You pay every cost and gain nothing.

**When to use it.** Several teams block each other in one codebase, *or* one part has very different needs (video processing, for example), *and* you have automated deployment, monitoring and tracing.

**When not to.** A small team, a new product with unknown borders, or "because Netflix does it".

**Extracting a service** (*strangler fig* pattern): make the module's border clean inside the monolith → give it its own data → put a facade in front → run the new service beside the old code and compare → move traffic step by step → delete the old code.

**Interview check.** Your team of six wants microservices for a new product. What do you say?

---

## Lesson 6: Service-to-service communication

**Synchronous (request and answer).** Use it when you cannot continue without the answer.

**Asynchronous (messages).** Use it when the work can happen later. The other side may even be down at that moment.

| Option | Good for | Watch out for |
| --- | --- | --- |
| REST with JSON | Default; readable, works everywhere | No built-in contract; publish OpenAPI |
| gRPC | Many internal calls, strict contracts, streaming | Browsers need a proxy; harder to read by eye |
| GraphQL | Clients that need flexible shapes | Usually at the edge, rarely between services |
| Queue or event | Work that can wait, several receivers | Repeats, ordering, delay |

**The network lies.** After a timeout you do not know whether the other side did the work. Five habits follow:

1. **Always set a timeout.** Node's built-in `fetch` can wait minutes for a silent server. Use `AbortSignal.timeout(ms)`.
2. **Retry only what is safe to repeat:** reads, or writes with an idempotency key. Retry on 502, 503, 504, 429 and network errors, not on other 4xx answers.
3. **Back off with jitter.** If all clients retry at the same moment, the recovering service falls over again. Retry at *one* level only: three layers with three attempts each make 27 calls.
4. **Pass on a request ID**, so that logs can be joined.
5. **Decide what happens without the answer.** An old value? A page without reviews? An error?

If a service fails for a while, a *circuit breaker* stops calling it for some seconds. You build one in Module 9.

**Trust.** "It came from the internal network" is not authentication. Between services use mutual TLS, short-lived tokens with an audience, or cloud identities (Module 14).

**Contracts.** Add fields freely. Do not remove or rename one until no caller uses it. Readers ignore unknown fields.

**Interview check.** Service A calls B with a 5-second timeout, and the client calls A with a 3-second timeout. What is wrong? *(A keeps working for a client that has already left. Inner timeouts must be shorter than outer ones.)*

---

## Lesson 7: API gateway

**In simple terms.** One reception desk for many services. Clients know one address.

```mermaid
sequenceDiagram
  participant C as Client
  participant G as Gateway
  participant P as Products
  participant R as Reviews
  C->>G: GET /product-page/kb
  G->>G: check token, create request ID
  par
    G->>P: GET /products/kb
  and
    G->>R: GET /reviews/kb
  end
  P-->>G: product
  R--xG: no answer in time
  G-->>C: product, reviews null, degraded true
```

**What belongs there:** routing, TLS, token checks, rate limits, request IDs, time limits, combining answers.

**What does not:** business rules. Otherwise every team must change the gateway for every feature, and you have built a new monolith at the front door.

[gateway.ts](code/src/gateway/gateway.ts) shows the important decision: the product is *essential*, the reviews are *optional*. If reviews are slow, the page still arrives, and `degraded: true` tells the client why something is missing.

**The gateway is not the only guard.** Services still check permissions and ownership, because only they know whose order it is.

**BFF (backend for frontend)** is a gateway made for one client. Next.js route handlers often play this role: the browser gets exactly what one screen needs, and tokens stay on the server.

**Do not build a general one yourself.** Use AWS API Gateway, an Application Load Balancer, NGINX, Kong or Traefik. Write your own code only for combining data. With a single backend you need no gateway; a reverse proxy is enough.

**Try it.** Set `timeoutMs` to 5,000 in [gateway.test.ts](code/test/gateway.test.ts). What does that do to a user when reviews hang?

**Interview check.** The gateway is a single point of failure. How do you handle that? *(Several stateless instances behind a load balancer, and as little logic as possible.)*

---

## Lesson 8: Event-driven architecture

**In simple terms.** Instead of *telling* others what to do, a module *announces* what happened. "Order o1 was confirmed." Whoever is interested reacts.

| | Command | Event |
| --- | --- | --- |
| Meaning | "Do this" | "This happened" |
| Name | `sendEmail` | `order.confirmed` |
| Receivers | Exactly one | Zero to many |
| Can be refused | Yes | No, it is already a fact |

**The benefit.** Adding loyalty points means adding one subscriber. Orders does not change.

**The price.** You can no longer read the flow from top to bottom. Keep a list of all events, their data and their subscribers. Ours is one typed interface in [events.ts](code/src/shop/shared/events.ts).

**What goes in an event?** An ID and the facts that most receivers need. Only an ID makes everyone call you back at once. The complete object makes your internal structure a public contract.

### The dual-write problem

```ts
await orders.insert(order);          // 1. saved
await broker.publish('order.placed'); // 2. the process dies before this line
```

The order exists, but nobody will ever hear about it. Swapping the lines is worse: an event about an order that does not exist. `try/catch` does not help when the process is gone.

**The transactional outbox** solves it. Write the event into your *own* database, in the same transaction. A relay sends it afterwards.

```mermaid
flowchart LR
  S[Service] -->|one transaction| DB[(orders + outbox)]
  R[Relay] -->|read unsent| DB
  R -->|send| B{{Broker or queue}}
  R -->|mark as sent| DB
```

[outbox.ts](code/src/messaging/outbox.ts) does this with MongoDB. The relay *locks* a message for a limited time. If it dies, another relay takes over when the lock ends.

**The relay can die between sending and marking**, so a message may arrive twice. This is *at-least-once delivery*. "Exactly once" does not exist on a network as a delivery guarantee. What you can build is at-least-once delivery with **idempotent receivers**: handling a message twice has the same result as once.

**Ordering is not guaranteed** either. The relay skips a message that failed and sends later ones first. Let receivers check the state, as `Order` does: a late `payment.failed` cannot cancel a confirmed order.

**Eventual consistency** is what the user notices: right after ordering, the status is still "pending". Show that honestly in the interface.

**Our in-memory bus is a simplification.** `publish` waits for its subscribers, so placing an order waits for the payment, and a crash loses events. That is fine for learning and for tests. Use the outbox with a queue when an event must not be lost.

**Not the same thing:** *event sourcing* stores events *instead of* the current state. *CQRS* uses separate models for writing and reading. Both are powerful, rarely needed, and not required for events.

**Try it.** Delete the line `if (started.has(orderId)) return;` in [payments/index.ts](code/src/shop/payments/index.ts). Which test fails, and what would it have cost a customer?

**Interview check.** How do you guarantee that an event is published if, and only if, the database change happened?

---

## Lesson 9: Message queues

**In simple terms.** A waiting line between a producer and a consumer. The producer adds a message and continues. Consumers take messages at their own speed.

```mermaid
flowchart LR
  P[Producer] --> Q[[Queue]]
  Q --> W1[Worker 1]
  Q --> W2[Worker 2]
  W2 -->|failed 3 times| D[[Dead letters]]
```

**What a queue gives you:** short responses, protection from peaks (the line grows, but the workers do not fall over), retries, and independence from a service that is down.

**Queue or publish-subscribe?** In a queue each message goes to *one* worker. In pub/sub every subscriber gets a copy. Real systems often combine them: one topic, and one queue per subscriber.

| Tool | Choose it when |
| --- | --- |
| **BullMQ** (Redis) | Node.js jobs: delays, retries, schedules. The common choice in MERN. Module 7 |
| **SQS**, with SNS or EventBridge | You are on AWS and want no servers to manage. Module 14 |
| **RabbitMQ** | You need flexible routing between many services |
| **Kafka** | Very many events, many independent readers, replaying history. Heavy to run |
| A collection in MongoDB | Few messages, and no extra system wanted |

**Vocabulary**

- **Acknowledge:** "done, delete it". Do this *after* the work, not before.
- **Visibility timeout or lock:** while one worker has the message, others do not see it. It must be longer than the job, or the job runs twice.
- **Dead-letter queue:** messages that failed too often. Someone must look at it, so give it an alert.
- **Poison message:** one that fails every time. Without an attempt limit it blocks the workers forever.
- **Backpressure:** more comes in than goes out. Watch the *age of the oldest message*, not only the length.

**Interview check.** The queue holds 200,000 messages and grows. What do you check? *(Are workers failing or slow? Is a dependency slow? Would more workers overload the database?)*

---

## Lesson 10: Background jobs

**In simple terms.** Work outside the request: emails, PDF invoices, image resizing, imports, nightly reports.

**Rule of thumb.** If the user does not need the result to continue, or it takes longer than about a second, make it a job. Answer `202 Accepted` with an ID, and offer a way to check the status.

**Do not do this:**

```ts
res.status(201).json(order);
sendEmail(order);          // lost on restart; an unhandled rejection can stop the process
```

[job-queue.ts](code/src/messaging/job-queue.ts) shows the parts of a real queue in about 60 lines:

| Part | Why |
| --- | --- |
| Job ID | Adding the same job twice does nothing |
| Attempts with growing delay | Short failures heal by themselves |
| `PermanentError` | A wrong email address does not improve with retries |
| Concurrency limit | Ten thousand jobs must not open ten thousand connections |
| Dead-letter list | Failures stay visible |

It loses everything on restart, so use it to understand BullMQ, not to replace it.

**Designing a job**

1. **Idempotent.** It *will* run twice someday.
2. **Small data.** Store the order ID, not the order. Load the current state when the job runs.
3. **Small steps.** One job per customer, not one job for 50,000 customers. Otherwise a failure at customer 49,000 starts from the beginning.
4. **Own process.** Run workers separately from the web server, so that a heavy PDF does not slow down requests.
5. **Stop cleanly.** On `SIGTERM`, finish the current job and take no new one.

**Scheduled jobs.** With `setInterval` or `node-cron` inside the web app, three instances send the report three times. Use a scheduler that runs once for the whole system (BullMQ schedulers, EventBridge Scheduler), or a lock in the database.

**Interview check.** A job charges a card, then crashes before saving the result. What happens on retry, and how do you make it safe?

---

## Lesson 11: Webhooks

**In simple terms.** The reverse of an API call: the other system calls *you* when something happens. Razorpay calls your server when a payment is captured, so you do not ask every second.

```mermaid
sequenceDiagram
  participant P as Provider
  participant A as Your endpoint
  participant Q as Queue
  P->>A: POST event, signature
  A->>A: check signature on the raw body
  A->>A: seen this ID before?
  A->>Q: add job
  A-->>P: 200, quickly
  Q->>Q: do the real work
```

**Receiving**

1. **Check the signature.** The URL is public, so anyone can send "payment captured". Provider and receiver share a secret, and the HMAC proves who sent the text.
2. **Use the raw body.** `express.json()` followed by `JSON.stringify` can change spaces or number formats, and the signature no longer matches. Use `express.raw({ type: 'application/json' })` on this route.
3. **Compare in constant time** with `timingSafeEqual`.
4. **Limit the age**, if the provider signs a timestamp. Otherwise a recorded request can be sent again next month.
5. **Ignore repeats** by event ID, with a unique index.
6. **Answer fast.** If you work for 30 seconds, the provider assumes failure and sends it again.
7. **Do not trust the order.** "Refunded" may arrive before "captured". When in doubt, ask the provider's API for the current state.
8. **Reconcile.** Webhooks get lost. A regular job compares open payments with the provider.

[webhooks.ts](code/src/messaging/webhooks.ts) implements points 1 to 6, with the event IDs kept in memory. Providers differ in header names and format, so always follow their documentation. Module 9 does this with Razorpay.

**Sending webhooks** to your customers: sign them, include an ID and timestamp, retry with growing delays for a day or more, show a delivery log, and use a job per receiver so that one slow server does not block others. Also protect yourself: a customer could enter an *internal* address as the target. This is SSRF (Module 11).

**Try it.** Remove the age check in `verifyWebhook`. Which test fails?

**Interview check.** Why can you not verify a webhook after `express.json()`?

---

## Lesson 12: Choosing an architecture

| | MVC | Layered | Clean | Modular monolith | Microservices |
| --- | --- | --- | --- | --- | --- |
| Answers the question | Where does request code go? | How do I separate roles? | How do I protect rules? | How do I separate business areas? | How do teams deploy independently? |
| Team | 1–3 | 1–8 | Any | 1 to several teams | Several teams |
| Extra effort | Very low | Low | Medium | Low to medium | Very high |
| Main risk | Fat controllers | Rules tied to the database | Too many files | Borders decay | Distributed monolith |

**They are not alternatives on one scale.** The first three organise code *inside* a module, the last two divide the *system*. Our shop is a modular monolith, whose orders module uses clean architecture and whose catalog is a single file.

```mermaid
flowchart TD
  A{New product, or small team?} -->|yes| MM[Modular monolith]
  A -->|no| B{Do teams block each other,<br/>or does one part need<br/>very different resources?}
  B -->|no| MM
  B -->|yes| C{Automated deployment,<br/>monitoring and tracing in place?}
  C -->|no| D[Build those first] --> MM
  C -->|yes| E[Extract one service, then evaluate]
```

**Write decisions down.** An *architecture decision record* (ADR) is half a page in the repository:

```markdown
# 7. Orders and payments communicate through events
Status: accepted, 2026-01-05
Context: A slow payment provider made checkout slow.
Decision: Orders writes to the outbox. Payments reacts to order.placed.
Consequences: Checkout is fast. The interface must show "payment pending".
  We must monitor the age of unsent messages.
Rejected: a direct call (keeps the coupling); Kafka (too heavy for 50 orders per hour).
```

The most valuable parts are *consequences* and *rejected*. They tell the next person whether the reasons still hold.

**Interview check.** For any architecture you recommend: what gets worse because of it?

[Next: part 2, SOLID and design patterns](theory-patterns.md)
