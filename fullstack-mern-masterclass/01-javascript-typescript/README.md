# Module 1: Advanced JavaScript and TypeScript for Backend

> **Status: written.** All code in `code/` is type-checked and has been run on Node.js 24.

- **Phase:** 1 (Runtime and API foundations)
- **Estimated time:** 25 hours
- **Prerequisites:** working React and TypeScript knowledge

You already write JavaScript every day. The difference on a server is that one process serves many users at once and runs for weeks. A slow loop freezes everyone, a small leak becomes a crash, and a shared variable can show one customer's data to another. This module revisits the language from that angle.

## Outcomes

By the end you can:

1. Predict the order of synchronous code, microtasks, timers and I/O callbacks, and explain it.
2. Run async work with limits, timeouts, cancellation and safe retries.
3. Process a file larger than memory using streams.
4. Find and fix a memory leak.
5. Separate expected failures from bugs, without leaking internals to clients.
6. Build an API whose server and client share one validated contract.

## Lessons

| # | Lesson | Code |
| --- | --- | --- |
| 1 | [Execution context and the call stack](theory.md#lesson-1-execution-context-and-the-call-stack) | – |
| 2 | [Event loop, microtasks and macrotasks](theory.md#lesson-2-event-loop-microtasks-and-macrotasks) | [01](code/src/01-event-loop-order.ts), [02](code/src/02-blocking-the-loop.ts) |
| 3 | [Promises and async/await](theory.md#lesson-3-promises-and-asyncawait) | [03](code/src/03-promises.ts), [lib/async](code/src/lib/async.ts) |
| 4 | [Closures and lexical scope](theory.md#lesson-4-closures-and-lexical-scope) | [04](code/src/04-closures.ts) |
| 5 | [Prototypes and inheritance](theory.md#lesson-5-prototypes-and-inheritance) | [05](code/src/05-prototypes.ts) |
| 6 | [Memory and garbage collection](theory.md#lesson-6-memory-and-garbage-collection) | [06](code/src/06-memory.ts) |
| 7 | [Buffers and streams](theory.md#lesson-7-buffers-and-streams) | [07](code/src/07-buffers-streams.ts) |
| 8 | [EventEmitter](theory.md#lesson-8-eventemitter) | [08](code/src/08-event-emitter.ts) |
| 9 | [Error handling](theory.md#lesson-9-error-handling) | [09](code/src/09-errors.ts), [lib/errors](code/src/lib/errors.ts) |
| 10 | [Interfaces vs types](theory-typescript.md#lesson-10-interfaces-vs-types) | [10](code/src/10-type-system.ts) |
| 11 | [Narrowing and type guards](theory-typescript.md#lesson-11-narrowing-and-type-guards) | [10](code/src/10-type-system.ts) |
| 12 | [Generics](theory-typescript.md#lesson-12-generics) | [10](code/src/10-type-system.ts) |
| 13 | [Utility, mapped and conditional types](theory-typescript.md#lesson-13-utility-mapped-and-conditional-types) | [10](code/src/10-type-system.ts) |
| 14 | [Decorators](theory-typescript.md#lesson-14-decorators) | [11](code/src/11-decorators.ts) |
| 15 | [Type-safe API development](theory-typescript.md#lesson-15-type-safe-api-development) | [12](code/src/12-type-safe-api.ts), [api/](code/src/api) |
| 16 | [Project configuration](theory-typescript.md#lesson-16-project-configuration) | [tsconfig](code/tsconfig.json) |

Then: [practical examples](practical-examples.md) → [exercises and mini project](exercises.md) → [best practices](best-practices.md) → [production guide](production-guide.md) → [interview questions](interview-questions.md)

## Setup

```bash
cd code
npm install
npm run typecheck
npm test
npm run ex src/01-event-loop-order.ts
```

`npm run ex` uses `tsx`, which strips types and runs the file. It does **not** check types; that is what `npm run typecheck` is for.

### Troubleshooting

**"This module needs Node.js 24 or later", but `node -v` shows 24.** npm scripts search `node_modules/.bin` in every parent folder before your normal PATH. If an npm package called `node` is installed in a parent folder, such as your home folder, scripts use that version instead. Compare:

```bash
node -v
npm exec -c "node -v"
```

If they differ, find the parent folder containing `node_modules/node`, check that nothing there needs it, and run `npm uninstall node` in that folder. Until then, call Node.js directly:

```bash
node --import tsx src/01-event-loop-order.ts
node --expose-gc --import tsx src/06-memory.ts
node --import tsx --test test/api.test.ts test/solutions.test.ts
```

## Suggested pace

| Week | Work |
| --- | --- |
| 1 | Lessons 1 to 5, exercises 1 to 3 |
| 2 | Lessons 6 to 13, exercises 4 to 6 |
| 3 | Lessons 14 to 16, mini project, interview questions |

## Before Module 2

You are ready when you can, without notes, explain why a JSON response of 50 MB hurts *other* users, draw the event loop, and say what backpressure is. Module 2 goes underneath this one, into libuv, the thread pool, worker threads and profiling.

[Next: Module 2](../02-nodejs/README.md) · [Roadmap](../ROADMAP.md)
