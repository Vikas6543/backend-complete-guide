# Cheat sheet: Module 1

**Event loop order:** synchronous code → microtasks (all) → timers → I/O → `setImmediate` → repeat. Microtasks run between every callback. The `nextTick` and promise order differs between CommonJS and ES modules.

| I want to... | Use |
| --- | --- |
| Run independent calls together | `Promise.all` |
| Accept partial results | `Promise.allSettled` |
| Process a long list | Concurrency limit |
| Set a deadline | `AbortSignal.timeout(ms)` |
| Combine cancellation signals | `AbortSignal.any([a, b])` |
| Survive a temporary failure | Backoff + jitter + cap, idempotent only |
| Move big data | `pipeline` from `node:stream/promises` |
| Read lines | `readline` with `for await` |
| Keep a cache in memory | Size limit + TTL + single flight |
| Do heavy CPU work | Worker thread or background job |

| Type task | Syntax |
| --- | --- |
| Limit to real keys | `K extends keyof T` |
| Type of a property | `T[K]` |
| Loop over keys | `{ [K in keyof T]: ... }` |
| Rename keys | `[K in keyof T as NewName]` |
| Capture part of a type | `T extends (infer U)[] ? U : never` |
| Check without widening | `value satisfies Type` |
| Exhaustive switch | `default: assertNever(x)` |
| Type from a schema | `z.infer<typeof Schema>` |

**Never:** sync I/O in a request · unbounded cache or `Promise.all` · per-request data in module variables · unknown error messages to clients · `as` on external data · continuing after `uncaughtException`.

**Memory:** `heapUsed` = JS objects · `external` = buffers · `rss` = everything, and what the platform limits.
