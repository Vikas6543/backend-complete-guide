# Module 1: best practices

## Async code

| Do | Avoid | Because |
| --- | --- | --- |
| Give every network call a timeout signal | Waiting forever | One stuck dependency ties up every request |
| Limit concurrency over lists | `Promise.all` on unbounded input | Exhausts connection pools |
| Retry with backoff, jitter and a cap | Immediate retries | Turns a blip into an outage |
| Retry only idempotent operations | Retrying payments blindly | Double charges |
| `return await` inside `try` | `return promise` inside `try` | The `catch` never sees the error |
| Await, or explicitly handle, every promise | Floating promises | Unhandled rejections end the process |

## State and memory

- Treat mutable module-level variables as shared by all users, because they are.
- Give every cache a size limit **and** an expiry.
- Whoever creates a listener, timer or stream is responsible for removing it.
- Stream anything whose size a user controls.

## Errors

- Classify errors by a stable `code`, not by message text.
- Translate errors at layer boundaries, and keep the original as `cause`.
- Log once, at the outermost boundary.
- Never send an unknown error's message to a client.

## Types

- `unknown` at the edges, validation, then precise types inside.
- Infer types from schemas, not the other way round.
- Prefer unions of valid states to objects full of optional fields.
- Prefer `Pick` over `Omit` for public output.
- A cast (`as`) needs a comment saying why it is sound.
- Prefer a readable type to a clever one.

## Essential, useful, optional

| Level | Items |
| --- | --- |
| Essential | Event loop, promises, errors, streams, narrowing, generics, runtime validation, `strict` |
| Useful | Branded types, mapped and conditional types, `AsyncLocalStorage`, heap snapshots |
| Optional | Decorators (unless you use NestJS), `WeakRef`, advanced type-level programming |

## Code review checklist

- [ ] Any synchronous file, crypto or process call in a request path?
- [ ] Any unbounded loop, array, cache or `Promise.all`?
- [ ] Does every outgoing call have a timeout?
- [ ] Is all external input validated before use?
- [ ] Could request data leak through module state?
- [ ] Can a failure expose internal details?
- [ ] Are listeners, timers and streams cleaned up on failure too?

[Next: production guide](production-guide.md)
