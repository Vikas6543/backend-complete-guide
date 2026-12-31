# Module 1 theory, part 1: the JavaScript runtime

Lessons 1 to 9. TypeScript is in [part 2](theory-typescript.md).

Outputs shown here were produced by the files in [code/src](code/src).

---

## Lesson 1: Execution context and the call stack

**In simple terms.** Whenever a function is called, JavaScript creates a record of what it needs: its variables, what `this` is, and where to look for names it does not define. These records are stacked. The top one is running, and nothing else can run until it finishes or pauses.

**Why it matters on a server.** There is one stack per thread, and by default your whole API runs on one thread. If one request holds the stack for 200 ms, every other request waits 200 ms.

**How it works internally.** An execution context is created in two steps:

1. **Creation.** Declarations are registered. `function` declarations are fully usable. `var` starts as `undefined`. `let`, `const` and `class` exist but cannot be read yet; that gap is the *temporal dead zone*.
2. **Execution.** Code runs line by line and assigns values.

```mermaid
flowchart BT
  G["Module context"] --> H["handleRequest()"] --> V["validateOrder()"] --> P["parseSku() running now"]
```

Calls add a frame and returns remove one. An `await` also removes the function's frame. Its local state moves to the heap and is restored later. That is why waiting for a database costs no stack, and why one thread can have thousands of requests in progress.

**Real-world use.** A recursive walk over a deeply nested user-supplied object can exhaust the stack and throw `RangeError: Maximum call stack size exceeded`. Someone can send that input on purpose, so limit depth or use a loop with your own array as the stack:

```ts
interface Category { id: string; children: Category[] }

function collectIds(root: Category): string[] {
  const ids: string[] = [];
  const pending = [root];
  while (pending.length > 0) {
    const node = pending.pop()!;
    ids.push(node.id);
    pending.push(...node.children);
  }
  return ids;
}
```

**Common mistakes**

- Thinking `await` blocks the thread. It pauses one function and frees the stack.
- Recursing over untrusted input with no depth limit.
- Doing heavy work at module top level, which delays startup and health checks.

**In production.** Stack traces are your first evidence. Give functions names, and enable source maps (`node --enable-source-maps`) so traces point to TypeScript lines.

**Try it.** Write a function that calls itself until it throws, counting the depth. Add ten local variables and compare. Why does the number change?

**Interview check.** What is the temporal dead zone, and why is it better than `var`'s `undefined`? *(It turns a silent wrong value into an immediate error.)*

---

## Lesson 2: Event loop, microtasks and macrotasks

**In simple terms.** Think of one cook in a kitchen. The cook never stands watching the oven. They start a dish, set a timer and take the next order. The event loop is the cook checking "what is ready for me now?" over and over.

**Why it exists.** Most API time is spent waiting on databases and networks. One thread per connection wastes memory on waiting threads. Node.js uses one thread for your code and lets the operating system report when I/O is ready.

**How it works internally**

```mermaid
flowchart TD
  T["Timers<br/>setTimeout, setInterval"] --> PC["Pending callbacks<br/>some system errors"]
  PC --> PO["Poll<br/>I/O callbacks; waits here when idle"]
  PO --> CH["Check<br/>setImmediate"]
  CH --> CL["Close callbacks"]
  CL --> T
  M["Between every callback:<br/>1. process.nextTick queue<br/>2. promise microtasks<br/>repeat until both are empty"]
  T -.-> M
  PO -.-> M
  CH -.-> M
```

- **Macrotasks** are the callbacks run by the phases: timers, I/O, `setImmediate`.
- **Microtasks** are promise continuations and `queueMicrotask`. The queue is emptied *completely* before the loop moves on.
- `process.nextTick` has its own queue, checked before promise microtasks.

From [01-event-loop-order.ts](code/src/01-event-loop-order.ts):

```text
1. sync start
2. sync end
3. promise microtask
4. nested microtask, still same drain
5. nextTick (after the promise queue drains)
6. timer (macrotask)
```

Line 5 surprises people. `nextTick` was called while the *promise* queue was already draining, so that queue finished first.

**An ES module subtlety.** Run this at the top level of a file:

```js
Promise.resolve().then(() => console.log('promise'));
process.nextTick(() => console.log('nextTick'));
```

| File type | Output |
| --- | --- |
| CommonJS (`.cjs`) | `nextTick`, then `promise` |
| ES module (`.mjs`) | `promise`, then `nextTick` |

An ES module is itself evaluated from inside a microtask, so the promise queue is already draining. Many interview answers state only the CommonJS result. Never write code that depends on this order.

**`setImmediate` vs `setTimeout(0)`.** From the main script the order is not guaranteed, because it depends on whether 1 ms has passed. Inside an I/O callback `setImmediate` always wins, because the check phase follows poll.

**What blocking looks like.** From [02-blocking-the-loop.ts](code/src/02-blocking-the-loop.ts), same work and same result (your numbers will differ):

```text
blocking: took=83ms worst loop delay=84ms
sliced  : took=95ms worst loop delay=19ms
```

Slicing is slightly slower overall, but no other user waits for the whole job.

**Which tool for CPU work?**

| Situation | Use |
| --- | --- |
| Under a few milliseconds | Just do it |
| Tens of milliseconds, divisible | Slices with `setImmediate` between them |
| Heavy, needed in the response | Worker threads (Module 2) |
| Heavy, not needed in the response | Background job (Module 7) |

**Common mistakes**

- `readFileSync`, `pbkdf2Sync` or `execSync` in a request handler.
- `JSON.parse` or `JSON.stringify` on huge payloads. Both are synchronous.
- A microtask that endlessly queues microtasks. Timers and I/O then never run.
- Expecting `setTimeout(fn, 100)` to run at 100 ms. It means *at least* 100 ms.

**In production.** Measure event-loop delay with `monitorEventLoopDelay` and alert on its high percentiles. If CPU is high and every endpoint slows down together, suspect blocking.

**Try it.** In example 02, change the slice size to 10,000 and to 30,000,000. Explain both results.

**Interview check.** Why can a recursive promise chain starve the server while a recursive `setImmediate` cannot?

---

## Lesson 3: Promises and async/await

**In simple terms.** A promise is a receipt for a result that is not ready. It is pending, then settles once as fulfilled or rejected, and never changes again.

**Why promises.** Callbacks required error handling at every level and made it easy to call back twice or never. Promises guarantee a single settlement and let errors travel up a chain.

**How `await` works internally.** `await x` wraps `x` in a promise, saves the function's state to the heap, and returns control to the caller. The remainder of the function is scheduled as a microtask when `x` settles. Code before the first `await` runs synchronously.

```mermaid
sequenceDiagram
  participant H as Handler
  participant L as Event loop
  participant D as Database
  H->>D: query
  H-->>L: await: frame leaves the stack
  L->>L: serves other requests
  D-->>L: result ready
  L->>H: microtask resumes the handler
```

**Sequential or parallel?** If two calls do not depend on each other, start both. In [03-promises.ts](code/src/03-promises.ts) two 100 ms calls take about 200 ms sequentially and about 100 ms with `Promise.all`.

| Combinator | Settles when | Use for |
| --- | --- | --- |
| `Promise.all` | All succeed, or the first fails | Every result is required |
| `Promise.allSettled` | All have settled | Partial results are useful |
| `Promise.race` | The first settles either way | Racing against a signal |
| `Promise.any` | The first succeeds | Redundant sources |

`Promise.all` rejecting does **not** stop the other operations. They continue and their results are ignored.

**Limit concurrency.** `Promise.all(tenThousandIds.map(fetchOrder))` starts ten thousand operations at once. It exhausts connection pools and triggers rate limits. Use a bounded pool, such as [`mapLimit`](code/src/lib/async.ts):

```ts
const orders = await mapLimit(ids, 10, (id) => orderClient.fetch(id));
```

**Timeouts and cancellation.** Every network call needs a deadline. Pass an `AbortSignal` so the work really stops:

```ts
const res = await fetch(url, { signal: AbortSignal.timeout(3_000) });
```

Racing against a `sleep` returns early but leaves the original request running and holding its connection.

**Retries.** The `retry` helper uses exponential backoff with *jitter*, a random delay. Without jitter, a thousand clients that failed together retry together, and knock the recovering service over again. Retry only when:

- the failure is temporary (timeouts, 429, 503), not permanent (400, 404); and
- the operation is *idempotent*, so doing it twice is the same as once. Retrying "charge card" without an idempotency key charges twice. Module 9 covers this.

**Common mistakes**

- **Floating promises:** calling an async function without `await` or `.catch`. A rejection becomes an unhandled rejection, which ends the process by default. Lint with `@typescript-eslint/no-floating-promises`.
- `array.forEach(async ...)`. `forEach` ignores the returned promises. Use `for...of` or `mapLimit`.
- `return promise` inside `try`. The `catch` block does not see its rejection. Use `return await`.
- Wrapping a promise in `new Promise(...)`, which commonly loses errors.

**In production.** Set outgoing timeouts shorter than the caller's timeout. If your load balancer gives up at 60 s but your database call may take 90 s, you do work nobody will receive.

**Try it.** Change `mapLimit` to collect failures instead of stopping. What should its return type be?

**Interview check.** What happens to the other requests when `Promise.all` rejects?

---

## Lesson 4: Closures and lexical scope

**In simple terms.** A function remembers the variables that surrounded it where it was *written*, even after the outer function has returned.

**How it works internally.** Each function holds a hidden reference to its surrounding *lexical environment*. A name is looked up locally first, then outward, to the module and global scopes. The closure captures the **variable**, not a copy of its value. Captured variables live on the heap for as long as any closure can reach them.

```mermaid
flowchart LR
  F["getOrLoad()"] --> E["createCache scope<br/>items, ttl"] --> M["Module scope"] --> G["Global scope"]
```

**Real-world use: single flight.** A popular cache key expires and 100 requests miss at the same moment. Without protection, that is 100 identical database queries. [04-closures.ts](code/src/04-closures.ts) uses a closure to share one promise:

```ts
export function singleFlight<T>(load: (key: string) => Promise<T>) {
  const inFlight = new Map<string, Promise<T>>();
  return (key: string): Promise<T> => {
    const existing = inFlight.get(key);
    if (existing) return existing;
    const promise = load(key).finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
  };
}
```

```text
100 concurrent callers, queries made: 1
```

This works within one process. Several servers need a distributed approach (Module 7).

**The dangerous version: shared request state.** In a browser, a module variable belongs to one user. On a server it belongs to *everyone*:

```ts
let currentUser = '';
const unsafeHandler = async (user: string) => {
  currentUser = user;
  await sleep(5); // another request overwrites currentUser here
  return `${user} sees data for ${currentUser}`;
};
```

```text
[ 'asha sees data for ravi', 'ravi sees data for ravi' ]
```

That is a data breach that passes every single-user test. Pass request data as arguments, or use `AsyncLocalStorage` for things like request IDs.

**Trade-offs.** Closures give privacy and simple dependency injection (`createOrderService({ db, mailer })`). Classes do the same with more structure. Either is fine; be consistent. Remember that a closure keeps everything it captures alive.

**Common mistakes**

- `var` in a loop: all callbacks share one binding and print `3, 3, 3`.
- A long-lived listener or timer that captures a whole `req` object.

**In production.** Treat every mutable module-level `let` in a code review as a question: is this meant to be shared by all users?

**Try it.** Write `once(fn)`. Then decide what should happen if `fn` is async and rejects: cache the failure, or allow another attempt?

**Interview check.** Does a closure capture a value or a variable? Prove it in four lines.

---

## Lesson 5: Prototypes and inheritance

**In simple terms.** When you read a property an object does not have, JavaScript asks its prototype, then that object's prototype, until it reaches `null`.

**Why it matters.** Methods are stored once on the prototype and shared by all instances. `class` is mostly clearer syntax over this mechanism, plus real additions such as `#private` fields.

```mermaid
flowchart LR
  R["repo<br/>own data"] --> U["UserRepository.prototype<br/>find()"] --> B["Repository.prototype<br/>find()"] --> O["Object.prototype<br/>toString()"] --> N["null"]
```

**`this` depends on the call, not the definition.** `service.describe()` sets `this` to `service`. Pulling the method out loses it. This is a frequent backend bug, because routers take bare functions:

```ts
router.get('/orders', controller.list);                         // `this` is lost
router.get('/orders', (req, res) => controller.list(req, res)); // correct
```

An arrow-function property also works, at the cost of one function per instance.

**Security: prototype pollution.** A naive deep merge of user JSON can write to `Object.prototype`, which nearly every object inherits from. From [05-prototypes.ts](code/src/05-prototypes.ts):

```text
after unsafe merge, a brand new object says isAdmin = true
after safe merge: undefined
```

If your code checks `if (user.isAdmin)`, everyone is now an administrator. Defences, strongest first:

1. Validate input against a strict schema, so unknown keys never get in.
2. Do not deep-merge untrusted objects.
3. Use `Map` or `Object.create(null)` for dictionaries with user-controlled keys.
4. Check with `Object.hasOwn(obj, key)` instead of `key in obj`.

**When to use inheritance.** Rarely. Extending `Error` is a good use. For sharing behaviour, prefer composition: pass collaborators in. Deep hierarchies make small changes risky.

**`private` vs `#private`.** TypeScript's `private` is a compile-time rule only, and the property still appears in `JSON.stringify`. `#field` is enforced by the engine. Neither protects a secret from someone who controls the process.

**Try it.** Send `{"constructor":{"prototype":{"isAdmin":true}}}` through both merge functions. What differs, and why?

**Interview check.** Explain what `new` does, step by step. *(Creates an object, links its prototype, runs the constructor with `this`, returns the object unless the constructor returns another one.)*

---

## Lesson 6: Memory and garbage collection

**In simple terms.** Memory is freed when nothing can reach it any more. A leak in JavaScript is therefore not forgotten memory. It is memory something *still remembers*.

**How it works internally.** V8 splits the heap by age, because most objects die young.

```mermaid
flowchart LR
  A["New objects"] --> Y["Young generation<br/>small, collected often and fast"]
  Y -->|"survives collections"| O["Old generation<br/>large, mark-sweep-compact"]
  Y -->|"unreachable"| F["Freed"]
  O -->|"unreachable"| F
```

- The **young generation** is cleaned by copying the survivors, so cost depends on what lives, not on garbage.
- The **old generation** is marked from *roots* (globals, the stack, active handles) and then swept. Much of this runs concurrently, but some pauses remain.
- **Buffers** store their bytes outside the V8 heap.

From [06-memory.ts](code/src/06-memory.ts):

```text
unbounded Map: +39MB for 5000 entries
LRU cache:     +1MB for 100 entries
50MB buffer: heapUsed +0MB, external +50MB
```

The last line matters: a dashboard showing only `heapUsed` would miss a 50 MB buffer. Watch `rss`, the process's total memory.

**The usual leaks**

| Cause | Fix |
| --- | --- |
| `Map` or object used as a cache with no limit | Size bound and TTL, or Redis |
| Listener added per request to a long-lived emitter | `once`, `off`, or an `AbortSignal` |
| `setInterval` never cleared | Clear it on shutdown or when its owner ends |
| Closure holding a large object | Capture only the field you need |
| Array collecting metrics or errors | Aggregate, or cap its length |

`WeakMap` holds its keys weakly, which suits metadata attached to an object you do not own. `WeakRef` is optional and rarely needed.

**Finding a leak**

1. Confirm the pattern: memory after garbage collection rises steadily and does not return.
2. Reproduce it locally with load.
3. Start with `node --inspect`, open `chrome://inspect`, and take a heap snapshot.
4. Apply more load and take a second snapshot.
5. Use the *Comparison* view and sort by growth. Follow *Retainers* to see what is holding the objects.

**Common mistakes**

- Raising `--max-old-space-size` to "fix" a leak. It only delays the crash.
- Taking heap snapshots on a busy production instance. A snapshot pauses the process, needs a lot of extra memory, and contains user data and secrets.

**In production.** Set the V8 limit below the container limit so that V8 collects before the platform kills the process. Leave room for buffers and stacks.

**Try it.** Remove the eviction line from `LruCache`, run the example, and find the retained objects with a snapshot.

**Interview check.** Can JavaScript collect two objects that reference each other? *(Yes. It checks reachability from roots, not reference counts.)*

---

## Lesson 7: Buffers and streams

**In simple terms.** A buffer is a fixed block of bytes. A stream moves data in small pieces, like water through a pipe, instead of filling a tank first.

**Why streams.** Reading a 2 GB file into memory for each of ten users needs 20 GB. Streaming needs a small buffer per user. The first bytes also arrive sooner.

**Bytes are not characters**

```text
'naïve ₹500'  characters=10 bytes=13
```

Use `Buffer.byteLength(text)` for size limits and `Content-Length`. Never cut UTF-8 at an arbitrary byte. Also note that `subarray` shares memory with the original, and `Buffer.allocUnsafe` may contain old data until you overwrite it.

**The four kinds**

| Type | Example |
| --- | --- |
| Readable | `fs.createReadStream`, incoming request |
| Writable | `fs.createWriteStream`, server response |
| Duplex | TCP socket |
| Transform | gzip, encryption |

**Backpressure** is how a slow consumer tells a fast producer to wait.

```mermaid
sequenceDiagram
  participant R as Readable (disk)
  participant W as Writable (slow client)
  R->>W: write(chunk)
  W-->>R: false: my buffer is full
  R->>R: pause
  W-->>R: drain: ready again
  R->>W: write(chunk)
```

Ignoring that `false` still works in development. In production, a client on a slow phone makes your server hold the entire file in memory.

**Use `pipeline`.** It handles backpressure, forwards errors and destroys every stream on failure. The older `a.pipe(b)` does not forward errors and can leak file descriptors.

```ts
import { pipeline } from 'node:stream/promises';

await pipeline(
  createReadStream('orders.csv'),
  createGzip(),
  createWriteStream('orders.csv.gz'),
);
```

You can also consume a stream with `for await...of`, which pauses reading while you `await` in the loop. That gives you backpressure for free, and it is how the [mini project](exercises.md#mini-project-streaming-order-importer) works.

**When not to stream.** Small JSON bodies. Buffering 5 KB is simpler. Streaming also makes error responses harder: once the headers have been sent, you cannot change the status to 500.

**Common mistakes**

- `readFile` for files whose size users control.
- Listening for `data` without any backpressure.
- Assuming chunks align with lines or characters. Use `readline` or `StringDecoder`.
- Breaking out of `for await` on a request. That destroys the socket by default, so the client sees a dropped connection. See the comment in [server.ts](code/src/api/server.ts), which found this through a failing test.

**In production.** For large user files, consider bypassing your server: the browser uploads straight to S3 with a presigned URL (Module 14).

**Try it.** In [07-buffers-streams.ts](code/src/07-buffers-streams.ts), make the transform throw halfway. Confirm that `pipeline` rejects.

**Interview check.** What does `write()` returning `false` mean, and what should you do?

---

## Lesson 8: EventEmitter

**In simple terms.** One part of the program announces "an order was placed". Others react, without the announcer knowing who they are.

**Why it matters.** Streams, HTTP servers and processes in Node.js are all emitters. Knowing its rules explains many crashes.

**How it works internally.** An emitter is a map from event names to arrays of functions. `emit` calls each function **synchronously, in order**, on the current stack. It is not a queue and has nothing to do with the event loop.

```mermaid
flowchart LR
  P["placeOrder()"] -->|"emit('placed')"| E["EventEmitter"]
  E -->|"1"| M["email listener"]
  E -->|"2"| A["analytics listener"]
```

Typed events, from [08-event-emitter.ts](code/src/08-event-emitter.ts):

```ts
interface OrderEvents {
  placed: [order: { id: string; total: number }];
  cancelled: [orderId: string, reason: string];
}
const orders = new EventEmitter<OrderEvents>();
```

**Three rules worth memorising**

1. An `error` event with no listener throws, and may end the process.
2. `emit` ignores returned promises. An async listener that rejects causes an unhandled rejection unless you catch inside it or set `captureRejections: true`.
3. If one listener throws synchronously, later listeners do not run and the error reaches whoever called `emit`.

**When to use what**

| Need | Tool |
| --- | --- |
| Loose coupling inside one process, loss acceptable | `EventEmitter` |
| Must survive a crash, or needs retries | Queue such as BullMQ (Module 7) |
| Other services must hear it | Message broker (Module 6) |

Emitting `order.placed` to send a confirmation email loses the email if the process restarts at that moment. That is a design decision, so make it deliberately.

**Common mistakes**

- Adding listeners per request. Node.js warns after more than ten listeners for one event. Investigate before raising the limit.
- Assuming listeners have finished their async work when `emit` returns.

**Try it.** Make the first `placed` listener throw. Which later lines still run?

**Interview check.** Is `emit` synchronous or asynchronous? How would you prove it?

---

## Lesson 9: Error handling

**In simple terms.** Separate failures you *expect* from failures that mean the code is *wrong*. Tell the user about the first kind. For the second, apologise to the user and give the details to your logs.

| | Expected (operational) | Bug (programmer error) |
| --- | --- | --- |
| Examples | Invalid input, not found, payment declined, timeout | `undefined` access, broken assumption |
| Client sees | Specific code and message | Generic 500 |
| Response | Handle it or retry | Log, alert, fix the code |

**Why centralise it.** If every handler formats errors itself, clients get ten formats, and one of them eventually leaks a connection string.

```mermaid
flowchart TD
  D["Database error"] -->|"thrown"| S["Service<br/>adds meaning, keeps cause"]
  S --> B["Boundary<br/>toAppError()"]
  B -->|"expected"| C["4xx with code"]
  B -->|"unknown"| G["500 generic message"]
  G --> L["Full error to logs"]
```

From [09-errors.ts](code/src/09-errors.ts):

```text
client sees: 404 { code: 'NOT_FOUND', message: 'Order x1 does not exist' }
client sees: 500 { code: 'INTERNAL', message: 'Something went wrong' }
log keeps:  ECONNREFUSED 10.0.3.17:27017
```

The internal address reaches the logs and never the client.

**Keep the cause.** When you translate an error, chain it: `throw new AppError('CONFLICT', 'Email already registered', { cause: error })`. Without it you lose the original stack trace.

**Throw or return a result?** Throwing suits errors handled far away, such as at the HTTP boundary. Returning `{ ok: false, reason }` suits outcomes the direct caller must deal with, because the compiler can insist on it. Pick one default. This course throws, and uses result unions for payment outcomes.

**Process-level handlers are a last resort.** After an uncaught exception, program state is unknown.

```ts
process.on('uncaughtException', (error) => {
  logger.fatal({ error }, 'uncaught exception');
  process.exit(1); // let the platform start a clean process
});
```

Flush logs first if your logger is asynchronous. Do not log and carry on.

**Common mistakes**

- `catch {}` or `catch (e) { console.log(e) }` followed by normal execution.
- Logging the same error at every layer. Log once, at the boundary.
- Throwing strings, which have no stack trace.
- Sending `error.message` from unknown errors to clients.
- Matching on message text. Use a stable `code`.

**Try it.** Add a `RATE_LIMITED` code with status 429. How many files change? The `Record<ErrorCode, number>` type should tell you if you forget one.

**Interview check.** Why should a process exit after an uncaught exception instead of continuing?

---

## Official documentation

- [The Node.js event loop](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick)
- [Don't block the event loop](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop)
- [Backpressure in streams](https://nodejs.org/en/learn/modules/backpressuring-in-streams)
- [Stream API](https://nodejs.org/api/stream.html) · [Events API](https://nodejs.org/api/events.html) · [Errors API](https://nodejs.org/api/errors.html)
- [MDN: JavaScript execution model](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Execution_model)
- [MDN: Memory management](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Memory_management)

[Continue to part 2: TypeScript](theory-typescript.md)
