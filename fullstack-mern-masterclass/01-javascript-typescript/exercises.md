# Module 1: exercises

Try each one before opening its solution. Solutions are tested in [solutions.test.ts](code/test/solutions.test.ts). To test your own version, put it in `code/src/exercises/` and change the import in that file.

## Exercise 1: predict the output (15 min)

**1a**

```js
async function f() { console.log('A'); await g(); console.log('B'); }
async function g() { console.log('C'); }
console.log('D');
setTimeout(() => console.log('E'), 0);
f();
new Promise((r) => { console.log('F'); r(); }).then(() => console.log('G'));
console.log('H');
```

**1b**

```js
const seen = [];
[1, 2, 3].forEach(async (id) => { await null; seen.push(id); });
console.log(seen.length);
```

**1c**

```js
Promise.reject(new Error('e')).catch(() => 1).then(console.log);
Promise.resolve(1).finally(() => 2).then(console.log);
```

<details><summary>Answers</summary>

- **1a:** `D A C F H B G E`. Everything up to the first `await` is synchronous, and so is the promise executor. `B` was queued before `G`. The timer is last.
- **1b:** `0`. `forEach` does not wait for the promises.
- **1c:** `1` and `1`. A `catch` that returns a value makes the chain succeed. The return value of `finally` is ignored.

</details>

## Exercise 2: write `Promise.all` (30 min)

Requirements: preserve order, accept plain values, resolve `[]` for empty input, reject on the first failure.

<details><summary>Hint</summary>Store results by index and count how many remain. What happens with <code>push</code>?</details>

[Solution](code/src/solutions/promise-all.ts)

## Exercise 3: a safe in-memory cache (60 min)

Build `TtlCache` with `getOrLoad(key, load)`:

- entries expire after `ttlMs`;
- at most `maxEntries` are kept;
- concurrent misses for one key call `load` once;
- a failed load is not cached;
- the clock can be injected, so tests need no real waiting.

[Solution](code/src/solutions/ttl-cache.ts). Then answer: what goes wrong when you run three copies of the server?

<details><summary>Answer</summary>Each copy has its own cache. They can disagree until entries expire, and one key can be loaded three times. Module 7 moves this to Redis.</details>

## Exercise 4: find the bugs (30 min)

This service has five production problems. List them, then fix them.

```ts
const cache: Record<string, any> = {};
let requestId = '';

export async function handleReport(req: IncomingMessage, res: ServerResponse) {
  requestId = req.headers['x-request-id'] as string;
  process.on('SIGTERM', () => res.end());
  const user = req.url!.split('/')[2]!;
  if (!cache[user]) cache[user] = JSON.parse(readFileSync(`./reports/${user}.json`, 'utf8'));
  audit(user, requestId);          // async function
  res.end(JSON.stringify(cache[user]));
}
```

<details><summary>Answers</summary>

1. `requestId` is shared by every request, so concurrent requests overwrite it. Make it local.
2. A `SIGTERM` listener is added per request and keeps `res` alive forever. Register one at startup.
3. `readFileSync` blocks everyone. Use the promise API.
4. `cache` never evicts. As a plain object it also resolves names such as `constructor`. Use a bounded cache based on `Map`.
5. `audit()` is a floating promise, so a rejection can end the process. Await it or handle its error.

Also: `user` is unvalidated input used in a file path. An encoded separator or, on Windows, a backslash can matter here. Module 11 covers path traversal. There is no error handling either.

</details>

## Exercise 5: type-level programming (45 min)

Write `PathParams<'/users/:userId/orders/:orderId'>`, producing `{ userId: string; orderId: string }`, and a `buildPath` that will not compile when a parameter is missing. Then write `DeepReadonly<T>`.

[Solution](code/src/solutions/types.ts), including compile-time tests.

## Exercise 6: extend the typed API (60 min)

1. Add `cancelOrder` (POST, body `{ orderId, reason }`) to [contract.ts](code/src/api/contract.ts). Run the type check before writing the handler and read the error.
2. Return 404 for an unknown order and 409 when it is already cancelled.
3. Add tests for all three outcomes.

---

## Mini project: streaming order importer

**Time:** 3 to 4 hours

**Scenario.** Partners upload CSV files of orders, sometimes millions of rows. The current importer reads the whole file into memory and crashes the API.

**Input**

```text
sku,quantity
KEYBOARD-1,2
```

**Requirements**

1. Accept any `Readable` and a `saveBatch(rows)` function. The importer must not know about files or databases.
2. Use constant memory, whatever the file size.
3. Validate each row. A bad row is counted and reported with its line number, and does not stop the import.
4. Save in batches, and do not read ahead while a save is running.
5. Cap the number of stored error samples.
6. Reject if the source fails, the database fails, the header is wrong, or an `AbortSignal` fires.

```mermaid
flowchart LR
  F["Readable source"] --> L["Lines"] --> V{"Valid row?"}
  V -->|"yes"| B["Batch of 500"] --> D["await saveBatch()"]
  V -->|"no"| E["Count + capped samples"]
  D -.->|"backpressure"| F
```

**Done when**

- [ ] Tests cover each failure in requirement 6
- [ ] An empty quantity is rejected, not imported as 0
- [ ] You generated a file of a million rows and watched memory stay flat
- [ ] You can explain where the backpressure comes from

[Reference solution](code/src/solutions/import-orders.ts). Compare designs only after yours works.

**Questions to answer in writing**

1. The process dies after batch 40. What happens on a re-run, and how would you avoid duplicates?
2. Two saves could safely run at once. What would you change, and what would become harder?
3. The solution does not support quoted CSV fields. Would you extend it or use a library? *(Use a maintained library. CSV has many edge cases.)*

[Next: best practices](best-practices.md)
