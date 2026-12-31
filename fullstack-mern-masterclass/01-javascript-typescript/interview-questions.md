# Module 1: interview questions

Answer out loud before opening each answer. For a 4–6 year role, interviewers want the trade-off and an example from your work, not a definition. Where you can, add "I saw this when...".

## Beginner

<details><summary>1. JavaScript is single-threaded. How does Node.js handle many requests?</summary>

Your JavaScript runs on one thread, but waiting does not occupy it. Network I/O is handed to the operating system, and some work, such as file access, goes to a small thread pool. When a result is ready its callback is queued. This works well for I/O-heavy APIs and badly for CPU-heavy work on the main thread.
</details>

<details><summary>2. What is the difference between a microtask and a macrotask?</summary>

Microtasks are promise continuations and <code>queueMicrotask</code>. Macrotasks are timers, I/O callbacks and <code>setImmediate</code>. The microtask queue is emptied completely after each macrotask, so microtasks that endlessly create more can starve I/O.
</details>

<details><summary>3. What is a closure? Give a backend use.</summary>

A function together with the variables of the scope it was created in. Uses: injecting dependencies through a factory, or keeping a private map of in-flight requests so concurrent callers share one query.
</details>

<details><summary>4. <code>unknown</code> or <code>any</code>?</summary>

Both accept every value. <code>any</code> disables checking. <code>unknown</code> requires narrowing before use, so it is right for request bodies and caught errors.
</details>

<details><summary>5. What is a Buffer?</summary>

A fixed-length sequence of bytes, a subclass of <code>Uint8Array</code>. Its length is in bytes, so it can exceed the number of characters in the same text.
</details>

## Intermediate

<details><summary>6. Compare <code>Promise.all</code>, <code>allSettled</code>, <code>race</code> and <code>any</code>.</summary>

<code>all</code> needs every result and rejects on the first failure, without cancelling the others. <code>allSettled</code> reports every outcome. <code>race</code> follows the first to settle, even if it fails. <code>any</code> gives the first success and rejects only if all fail.
</details>

<details><summary>7. Which runs first, <code>process.nextTick</code> or a promise callback?</summary>

In CommonJS main code, <code>nextTick</code>. At the top level of an ES module, the promise callback, because the module is already being evaluated in a microtask. Then add that production code should not depend on it. Knowing the ES module case is a strong signal.
</details>

<details><summary>8. What is backpressure?</summary>

A slow consumer signalling a fast producer to pause. <code>write()</code> returns <code>false</code> when its buffer passes the high-water mark, and <code>drain</code> says to continue. Ignoring it makes memory grow. <code>pipeline</code> handles it.
</details>

<details><summary>9. Why prefer <code>pipeline</code> to <code>.pipe()</code>?</summary>

<code>.pipe()</code> handles backpressure but does not forward errors or clean up the other streams, so failures can leak file descriptors. <code>pipeline</code> does all of that and returns a promise.
</details>

<details><summary>10. When would you choose <code>type</code> over <code>interface</code>?</summary>

For unions, tuples, and mapped or conditional types. <code>interface</code> suits object contracts and supports declaration merging, which is how Express's <code>Request</code> is extended.
</details>

<details><summary>11. What makes discriminated unions useful?</summary>

They make invalid combinations impossible to express, and with a <code>never</code> check the compiler lists every place that must handle a new state.
</details>

<details><summary>12. How do memory leaks happen in a garbage-collected language?</summary>

Objects stay reachable when no longer needed: unbounded caches, listeners, timers, and closures over large objects. The collector is working correctly; the program is still holding a reference.
</details>

## Advanced

<details><summary>13. Explain V8's generational garbage collection and what it means for API code.</summary>

New objects go to a small young generation that is collected often by copying survivors. Those that survive move to the old generation, which uses mark, sweep and compact, much of it concurrently. Many short-lived objects per request are cheap. Medium-lived objects, such as large batches held during slow calls, get promoted and make collections more expensive.
</details>

<details><summary>14. Your code has strict TypeScript. Why validate at runtime?</summary>

Types are erased. Requests, database documents, environment variables and third-party responses all arrive unchecked. A schema checks the real value, and the static type can be inferred from it so the two agree.
</details>

<details><summary>15. How would you propagate cancellation through a request?</summary>

Create an <code>AbortController</code> per request, abort it if the client disconnects, and combine it with a deadline using <code>AbortSignal.any</code>. Pass the signal to every call that accepts one. Be careful with writes: aborting after a commit does not undo it, so writes need transactions or idempotency.
</details>

<details><summary>16. What is a distributive conditional type?</summary>

When the checked type is a bare type parameter, the condition is applied to each union member and the results are joined. So <code>T extends unknown ? T[] : never</code> with <code>string | number</code> gives <code>string[] | number[]</code>. Wrap both sides in tuples to prevent it.
</details>

<details><summary>17. Should a process continue after <code>uncaughtException</code>?</summary>

No. The error left some operation half finished, so locks, connections or memory may be inconsistent. Log, exit, and let a supervisor start a clean process. Requests in progress on that instance may fail, which is why you run several.
</details>

## Scenario-based

<details><summary>18. A user occasionally sees another user's name. It cannot be reproduced locally.</summary>

Suspect shared state between requests: a module variable or singleton field assigned per request, or a cache key without the user ID, including at the CDN. It appears only when requests overlap, so reproduce it with concurrent load. Treat it as a security incident: mitigate first, then assess who was affected.
</details>

<details><summary>19. You must import a 5 GB CSV nightly.</summary>

Stream it, validate per row, write in batches while awaiting each one, and cap collected errors. Run it as a background job, not in the API process. Make it restartable: record progress, and use upserts on a natural key so a re-run does not duplicate data.
</details>

<details><summary>20. A partner API became slow and your entire service went down. Why, and what changes?</summary>

Without timeouts, requests waited and accumulated, using memory and connections until unrelated endpoints failed. Add timeouts, a concurrency limit for that partner, a circuit breaker, and a fallback. Call it from a background job if the user need not wait.
</details>

## Debugging

<details><summary>21. The order is sometimes saved without items. Why?</summary>

```ts
items.forEach(async (item) => { await saveItem(order.id, item); });
await markComplete(order.id);
```

<code>forEach</code> does not wait, so the order is marked complete early, and a failed save becomes an unhandled rejection. Use <code>await mapLimit(items, 5, ...)</code> or a bulk insert. If it must be all or nothing, use a transaction.
</details>

<details><summary>22. The <code>catch</code> never runs. Why?</summary>

```ts
async function load() {
  try { return fetchOrder(); } catch { return null; }
}
```

The promise is returned before it rejects, so the function has already left the <code>try</code>. Write <code>return await fetchOrder()</code>.
</details>

<details><summary>23. Logs show <code>MaxListenersExceededWarning</code>. What do you do?</summary>

Find the emitter and event in the warning, and run with <code>--trace-warnings</code> to locate the call. Usually a listener is added per request to a long-lived object. Move it to startup or remove it afterwards. Raise the limit only if the count is truly bounded and intended.
</details>

## Coding

| Task | Time | Reference |
| --- | --- | --- |
| Implement `Promise.all` | 15 min | [promise-all.ts](code/src/solutions/promise-all.ts) |
| Run async tasks with a concurrency limit | 20 min | [async.ts](code/src/lib/async.ts) |
| Retry with exponential backoff and jitter | 15 min | [async.ts](code/src/lib/async.ts) |
| LRU cache with O(1) operations | 20 min | [06-memory.ts](code/src/06-memory.ts) |
| TTL cache with single flight | 30 min | [ttl-cache.ts](code/src/solutions/ttl-cache.ts) |

Say your assumptions first: what happens on failure, on empty input, and whether order matters. That often scores as much as the code.

## Architecture

<details><summary>24. How would you share types between a Next.js app and a Node.js API?</summary>

In one repository, a shared package of schemas from which both sides infer types. For separate teams or non-TypeScript clients, publish OpenAPI and generate clients. Either way, validate at runtime, treat removals as breaking changes, and remember old clients stay open in browser tabs after a deploy.
</details>

<details><summary>25. An endpoint generates PDFs, taking 2 seconds of CPU. Design it.</summary>

Do not run it on the main thread. For low volume where the user waits, use a worker-thread pool. In general, accept the request, return 202 with a job ID, process it from a queue in a separate worker service, store the file in object storage, and notify the user. The API stays responsive and workers scale separately. The costs are an extra service, job status handling and eventual completion.
</details>

[Back to the module](README.md) · [Track your progress](../PROGRESS.md)
