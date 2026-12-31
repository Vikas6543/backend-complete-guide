# Module 1: practical examples

A guided tour of [code/](code). For each file: predict, run, then change it. Run everything from the `code` folder.

| Example | Command | Look for |
| --- | --- | --- |
| Event loop order | `npm run ex src/01-event-loop-order.ts` | Which queue each line came from |
| Blocking | `npm run ex src/02-blocking-the-loop.ts` | Worst loop delay, not total time |
| Promises | `npm run ex src/03-promises.ts` | Peak concurrency of 3; the cause of the timeout |
| Closures | `npm run ex src/04-closures.ts` | 100 callers, 1 query; the shared-state breach |
| Prototypes | `npm run ex src/05-prototypes.ts` | Pollution before and after the fix |
| Memory | `npm run ex -- --expose-gc src/06-memory.ts` | The buffer missing from `heapUsed` |
| Streams | `npm run ex src/07-buffers-streams.ts` | Pauses for `drain` |
| Events | `npm run ex src/08-event-emitter.ts` | Listeners finishing before `emit` returns |
| Errors | `npm run ex src/09-errors.ts` | What the client sees and what the log keeps |
| Types | `npm run typecheck` | Break something in file 10 and read the error |
| Decorators | `npm run ex src/11-decorators.ts` | The timer also covers the blocked call |
| Typed API | `npm run ex src/12-type-safe-api.ts` | The validation error body |

## Walkthrough 1: from a slow endpoint to a safe one

An order page needs the customer, their orders, and recommendations.

**Version 1: correct but slow.** Each call waits for the previous one.

```ts
const customer = await getCustomer(id);
const orders = await getOrders(id);
const recommended = await getRecommendations(id);
```

**Version 2: fast but fragile.** If recommendations fail, the page fails.

```ts
const [customer, orders, recommended] = await Promise.all([
  getCustomer(id), getOrders(id), getRecommendations(id),
]);
```

**Version 3: fast, and clear about what is essential.**

```ts
const [customer, orders, recommended] = await Promise.all([
  getCustomer(id),
  getOrders(id),
  getRecommendations(id, { signal: AbortSignal.timeout(300) }).catch((error: unknown) => {
    logger.warn({ error }, 'recommendations unavailable');
    return [];
  }),
]);
```

The optional call has its own short deadline and a fallback, and the failure is still logged. Ask of every dependency: *what should the user see when this one is down?*

## Walkthrough 2: a request through the typed API

```mermaid
sequenceDiagram
  participant C as Typed client
  participant S as server.ts
  participant Z as Zod contract
  participant H as Handler
  C->>S: POST /v1/orders
  S->>S: match route, read body up to 100 KB
  S->>Z: safeParse(body)
  alt invalid
    Z-->>C: 400 with field details
  else valid
    Z->>H: typed body
    H-->>S: result
    S->>Z: parse(result), drops extra fields
    S-->>C: 201 order
  end
```

Things to notice in [server.ts](code/src/api/server.ts):

1. **The size limit is counted while reading.** A `Content-Length` header can be absent or false.
2. **There is one cast, with a comment.** Dynamic route lookup loses the link between a name and its types. The schema check just above it is what makes the cast sound.
3. **There is one `catch`.** Handlers throw, and one place decides what the client sees.

### A real bug from building this

The first version threw an error as soon as a body exceeded the limit. It looked right. The test for oversized bodies failed because leaving a `for await` loop destroys the stream, and for a request that means the socket. The client got a dropped connection instead of an answer.

The fix was `req.iterator({ destroyOnReturn: false })`, plus `Connection: close` so the connection is not reused with unread data. The lesson: test failure paths over a real connection, not only by calling functions.

## What this server leaves out

It is a teaching server. It has no authentication, path parameters, rate limiting, request IDs or graceful shutdown. Module 3 rebuilds it properly on Express.

[Next: exercises](exercises.md)
