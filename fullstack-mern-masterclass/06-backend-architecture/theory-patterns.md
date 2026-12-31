# Module 6 theory, part 2: SOLID and design patterns

Lessons 13 to 21. [Part 1](theory.md) covers architecture and communication.

A pattern is a name for a solution that many people found independently. The names help a team talk. Using a pattern without having its problem makes code worse, so every lesson here also says when **not** to use it.

---

## Lesson 13: SOLID principles

Five guidelines for code that can be changed without fear. They come from class-based languages, but they apply equally to functions and modules. All examples: [01-solid.ts](code/src/patterns/01-solid.ts).

| Principle | In simple terms | Sign that it is broken |
| --- | --- | --- |
| **S**ingle responsibility | One reason to change | "It loads the data, formats it *and* emails it" |
| **O**pen/closed | Add behaviour by adding code, not by editing working code | A `switch` on a type that grows in five files |
| **L**iskov substitution | A replacement keeps every promise of the original | A method that throws "not supported" |
| **I**nterface segregation | Ask only for what you use | A test must fake 20 methods to use one |
| **D**ependency inversion | Rules define interfaces; details implement them | A service imports `mongoose` or a provider's library |

**S.** "One responsibility" does not mean "one function". It means that one *kind of person* asks for changes. If accounting and marketing both request changes to the same class, split it.

**O.** `DailyReport` can produce CSV or JSON without being edited, because the format is passed in:

```text
sales-2026-01-05.csv: day,total | 2026-01-05,60000
sales-2026-01-05.json: [{"day":"2026-01-05","totalPaise":60000}]
```

Do not prepare for changes that nobody asked for. A `switch` in *one* place with three cases is good code. TypeScript even warns about a forgotten case.

**L.** This one surprises people, because the compiler does not find the problem. `ReadOnlyStorage extends MemoryStorage` compiles, but `save` throws, and a caller that worked before now fails:

```text
normal storage: data
broken substitute: read only
```

It also applies to your fakes. While writing this module, the in-memory repository silently *replaced* an order with the same ID, while MongoDB refused it. Tests with the fake would have hidden a real bug. That is why both now pass one shared **contract test**: [repository.test.ts](code/test/repository.test.ts).

**I.** In TypeScript this is cheap. The orders module needs one method of the catalog, so its port `PriceList` has one method. TypeScript compares structure, so the catalog fits without knowing about it.

**D.** Covered by [Lesson 3](theory.md#lesson-3-clean-architecture) and the next lesson.

**Common mistake.** Treating SOLID as a law, and producing an interface for every class. If there is one implementation and you do not need to replace it in tests, use the class directly.

**Interview check.** Give an example of a Liskov violation from real work. *(Good one: a fake in tests that behaves differently from the real database.)*

---

## Lesson 14: Dependency injection

**In simple terms.** An object receives what it needs instead of fetching it. You know this from React: props instead of a global variable.

```ts
// Hidden: impossible to replace in a test, connects as soon as it is imported.
import { db } from '../db.ts';
export class OrderService { place() { return db.collection('orders').insertOne(/* ... */); } }

// Injected: the signature shows everything it needs.
export class OrderService {
  constructor(deps: { orders: OrderRepository; stock: StockReserver; events: Publisher; newId: () => string }) {}
}
```

Even `newId` is injected, so tests get predictable IDs. Do the same with the clock (`now: () => Date`) when time matters.

**The composition root** is the single place where real objects are created and connected. Ours is [compose.ts](code/src/shop/compose.ts), about 30 lines. Everything else only sees interfaces. The server's start file calls it with real parts, and a test calls it with fakes.

**Three words that are often confused**

- *Dependency inversion* is the principle: rules own the interface.
- *Dependency injection* is the technique: pass it in.
- A *container* (NestJS, Awilix, tsyringe) is a tool that does the passing automatically.

**Do you need a container?** Not with 30 objects. Plain functions give compile-time errors when something is missing, and "go to definition" works. A container helps with hundreds of classes or objects per request. NestJS includes one, and then you should use it.

**Common mistakes**

- Passing the container into services (`container.get('orders')`). This is the *service locator*, and it hides dependencies again.
- Constructors with ten parameters. DI did not cause that. It shows that the class does too much.

**Interview check.** How does DI help testing, and why not simply mock the import? *(Mocking imports ties the test to file paths and module loading. Passing a fake needs no tool.)*

---

## Lesson 15: Service pattern

**In simple terms.** A service contains one use case of the business: "place an order". It can be called from a route, a job, a script or a test.

A service method usually has this shape: load → let the domain decide → save → announce.

```ts
async confirm(orderId: string): Promise<void> {
  const order = await this.#change(orderId, (o) => o.confirm());
  if (order) await this.#d.events.publish('order.confirmed', { orderId, customerId: order.customerId });
}
```

**What does not belong in it:** `req`, `res`, status codes, cookies. It throws a `DomainError` with a code such as `OUT_OF_STOCK`, and *one* place in the web layer turns that into 409.

**Domain or service?** A rule about one object goes into the object: "a confirmed order cannot be cancelled". Coordination between several goes into the service: "reserve stock, then save, and give the stock back if saving fails".

**Failure in the middle.** Look at `place` in [order.service.ts](code/src/shop/orders/application/order.service.ts). Stock and orders are separate modules, without a shared transaction, so a failed save triggers `release`. If the *process* dies between the two steps, not even that runs. A real system therefore gives each reservation an expiry time. This is [Exercise 5](exercises.md#exercise-5-reservations-that-expire-90-min).

**Common mistakes**

- `UserService` with 60 methods. Split by use case: `RegistrationService`, `ProfileService`.
- Services that call each other in circles. Use an event, or move the shared part out.

**Interview check.** Where do you put validation? *(Format of the input at the edge, with Zod. Business rules in the domain. Uniqueness in the database.)*

---

## Lesson 16: Repository pattern

**In simple terms.** An object that behaves like a collection of orders: find, add, update. Only it knows that MongoDB exists.

```ts
export interface OrderRepository {
  findById(id: string): Promise<Order | null>;
  insert(order: Order): Promise<void>;
  updateIfStatus(order: Order, from: OrderStatus): Promise<boolean>;
}
```

**Read the third method again.** A simple `save(order)` would allow a *lost update*: two people load a pending order, one confirms, one cancels, and the last one wins. The rule "only if it is still pending" must be part of the interface, because only the database can check it atomically. A repository should hide *how* data is stored, not *that* others use it at the same time.

**Good repositories**

- Speak the language of the business: `findOverdue(now)`, not `find({ status: 1, due: { $lt } })`.
- Return domain objects, not Mongoose documents. A document with `.save()` lets anyone write past the repository.
- Translate errors: the duplicate-key code 11000 becomes `CONFLICT`.

**The honest objection.** Mongoose already is an abstraction over MongoDB. A generic `BaseRepository` with `find(filter)`, `update(filter)` only renames it, and adds nothing. Use a repository when there are rules worth protecting. For a simple settings page, call the model in the service.

**What about lists and reports?** Screens with filters and joins do not need domain objects. Write a separate query function that returns plain data. This is a small, practical form of CQRS.

**And transactions over two repositories?** Pass a session or a "unit of work" from the service, as in Module 4. If you need this often, the two probably belong in one module.

**Interview check.** Is the repository pattern useful with Mongoose? Argue both sides.

---

## Lesson 17: Factory pattern

**In simple terms.** A function that decides *which* object to create, and how. Callers get something ready to use.

```ts
type MailConfig = { provider: 'console' } | { provider: 'smtp'; host: string };
function createMailer(config: MailConfig): Mailer {
  switch (config.provider) {
    case 'console': return { send: (to) => `printed mail to ${to}` };
    case 'smtp': return { send: (to) => `sent to ${to} through ${config.host}` };
  }
}
```

The `if (production)` question is asked once, at the start, instead of in every place that sends mail. The *discriminated union* makes it impossible to choose SMTP without a host.

**Other forms you have already met**

- `createShop`, `createOrdersModule`: build a group of connected objects.
- `Order.place` and `Order.restore`: *static factories* with a private constructor. One checks the rules for new orders, the other rebuilds saved ones. `new Order()` could not express the difference.
- Test factories: `newOrder({ status: 'confirmed' })`.

**When not to use it.** When there is one class with simple arguments. `new Map()` needs no `MapFactory`.

**Interview check.** Factory or strategy? *(A factory chooses and creates an object. A strategy is the interchangeable behaviour itself. They are often used together.)*

---

## Lesson 18: Singleton pattern

**In simple terms.** Exactly one instance in the application, such as one database connection pool.

**In Node.js you rarely need the pattern.** A module is evaluated once and cached, so an exported object is already shared:

```ts
export const db = new MongoClient(url); // one per process
```

**One instance is often right. Global access is the problem.** [02-singleton-factory.ts](code/src/patterns/02-singleton-factory.ts) prints:

```text
hidden state leaks between tests: INV-1 INV-2
each test starts fresh: INV-1 INV-1
```

With `GlobalCounter.getInstance()`, the second call depends on the first. Tests influence each other, and the function's signature does not show that it uses a counter.

**Better:** create one instance in the composition root and pass it on. It is still a single instance, without a global.

**"One" means one per *process*.** Four cluster workers or three containers have four or three of them. A counter, cache, lock or rate limit in a singleton is therefore wrong as soon as you scale. Shared state belongs in Redis or the database.

**The Next.js exception.** Hot reload evaluates modules again in development and opens new connections every time, so the usual advice is to keep the client on `globalThis` there.

**Fine as module-level values:** a logger, configuration that never changes, pure functions.

**Interview check.** Is a Mongoose connection a singleton? What happens with 10 containers and a pool size of 100? *(Up to 1,000 connections, which may exceed the database limit.)*

---

## Lesson 19: Strategy pattern

**In simple terms.** Several ways to do the same thing behind one interface. The caller does not care which one is used. In React: passing a `compare` function to a sortable table.

```ts
export interface PaymentMethod {
  readonly name: string;
  feePaise(totalPaise: number): number;
  charge(orderId: string, amountPaise: number): Promise<{ paymentId: string }>;
}
```

Without it, every place contains `if (method === 'cod') … else if (method === 'card') …`: the fee, the charge, the refund, the receipt. A new method means finding all of them. With it, [methods.ts](code/src/shop/payments/methods.ts) has one object per method, and the payments module looks it up in a `Map`.

**In TypeScript a strategy can simply be a function:**

```ts
type Discount = (totalPaise: number) => number;
const tenPercent: Discount = (total) => Math.round(total * 0.9);
```

**Mind unknown keys.** The method name comes from the user. A `Map` returns `undefined` for unknown names, but a plain object also finds `constructor`. Decide what happens then. Our shop cancels the order and gives the reason.

**When not to use it.** Two cases, in one place, that rarely change: an `if` is clearer.

**Our simplification.** Cash on delivery "succeeds" immediately here. In reality the money arrives days later, so the order needs another status.

**Interview check.** How would you add UPI without changing existing payment code?

---

## Lesson 20: Adapter pattern

**In simple terms.** A travel plug. It does not change the electricity, only the shape. Your code speaks its own language, and the adapter translates to the provider's.

| | Our side | Provider's side |
| --- | --- | --- |
| Amount | `10005` paise | `"100.05"` rupees, as text |
| Method | `charge(orderId, …)` | `createPayment({ idempotency_key, … })` |
| Refused | throws `PaymentDeclined` | `state: 'declined'` |

`createCardPayments` in [methods.ts](code/src/shop/payments/methods.ts) is the only place that knows the right-hand column. If the provider changes, or you change providers, one file changes.

**Translate errors and meaning too, not only names.** An adapter that lets the provider's error objects through has not finished its job.

**Design the interface from your need**, not from the provider's documentation. An interface that copies Razorpay's 40 fields is useless for the next provider.

**The amounts are the dangerous part.** Paise are converted with whole numbers, not with `amount / 100`, and `padStart` keeps the zero in `100.05`.

**Adapter, facade or proxy?** An adapter changes an interface into the one you need. A facade gives a simple entrance to something complicated. A proxy keeps the same interface and adds something, such as caching.

**Testing.** Test the adapter against the provider's *sandbox* in a few separate tests, and use a fake everywhere else.

**Try it.** Remove `.padStart(2, '0')`. A test fails. How much would the customer have paid? *(100.5 instead of 100.05: 45 paise too much.)*

**Interview check.** How do you protect a codebase from a payment provider's library?

---

## Lesson 21: Observer pattern

**In simple terms.** Others register to be told when something happens. You know it as `addEventListener` and Redux's `subscribe`. In Node.js it is `EventEmitter`.

Our [EventBus](code/src/shop/shared/events.ts) is a small typed observer. It differs from `EventEmitter` in two important ways:

| | `EventEmitter` | Our `EventBus` |
| --- | --- | --- |
| Listener throws | The error reaches the *publisher*, and later listeners do not run | Reported; others continue |
| Async listener | `emit` does not wait. A rejection becomes an unhandled rejection, unless `captureRejections` is on | Awaited and caught |
| Types | Names and data loosely typed by default | Wrong name or data does not compile |

**Why isolation matters.** The mail server is down. Should the customer's order fail? The test "a broken subscriber does not break the order" says no.

**Isolation can also hide failures.** A caught error that nobody reads is worse than a crash. `onHandlerError` must be connected to logging and alerts.

**Observer, pub/sub or queue?** An observer works inside one process and is lost with it. Pub/sub with a broker crosses processes. A queue also stores the message until somebody has handled it. Choose by one question: *what if the receiver is down right now?*

**Common mistakes**

- Forgetting to unsubscribe objects that live briefly, which leaks memory.
- Events used as hidden function calls: publishing `calculate.total` and waiting for an answer event. If you need the answer, call the function.
- Chains of events that trigger each other. More than about three steps should be an orchestrated process ([Lesson 5](theory.md#lesson-5-microservices)).

**Try it.** Let errors pass through `publish` by removing the `catch`. Two tests fail. Explain both.

**Interview check.** Why is `emitter.emit('order.placed')` not enough for sending invoices?

[Next: practical examples](practical-examples.md)
