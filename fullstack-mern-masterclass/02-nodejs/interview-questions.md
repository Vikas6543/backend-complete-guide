# Module 2: interview questions

Answer aloud first. Then add the example from your own work that proves it.

## Beginner

<details><summary>1. What are V8 and libuv?</summary>

V8 compiles and runs JavaScript and manages its memory. libuv provides the event loop, asynchronous I/O and a thread pool. Node.js connects them and adds its standard library.
</details>

<details><summary>2. Is Node.js single-threaded?</summary>

Your JavaScript runs on one main thread by default. The process also has V8 helper threads and libuv's pool, and you can add worker threads. Precise wording here makes a good first impression.
</details>

<details><summary>3. <code>dependencies</code> or <code>devDependencies</code>?</summary>

The first is needed when the app runs, the second only to build or test it. Production installs use <code>npm ci --omit=dev</code>.
</details>

<details><summary>4. Why commit <code>package-lock.json</code>?</summary>

It records the exact tree and integrity hashes, so every machine installs the same thing. <code>npm ci</code> enforces it.
</details>

<details><summary>5. How do <code>require</code> and <code>import</code> differ?</summary>

<code>require</code> is synchronous and returns an object at that line. <code>import</code> is linked before execution, gives live read-only bindings, and supports top-level <code>await</code>.
</details>

## Intermediate

<details><summary>6. Which operations use the libuv thread pool?</summary>

Most <code>fs</code> calls, <code>dns.lookup</code>, asynchronous <code>crypto</code> hashing such as <code>pbkdf2</code> and <code>scrypt</code>, and <code>zlib</code>. Network sockets use the operating system's event mechanism. The default size is four.
</details>

<details><summary>7. <code>spawn</code>, <code>exec</code>, <code>execFile</code> or <code>fork</code>?</summary>

<code>spawn</code> streams output. <code>execFile</code> buffers it. <code>exec</code> runs through a shell, so outside input is dangerous. <code>fork</code> starts another Node.js process with a message channel.
</details>

<details><summary>8. Worker threads or cluster?</summary>

Workers keep one process responsive during CPU work. Cluster runs several processes on one port for throughput. With containers you normally replace cluster with more containers, but may still need workers.
</details>

<details><summary>9. What does graceful shutdown involve?</summary>

On <code>SIGTERM</code>: fail readiness, stop accepting connections, let current requests finish and close their connections, then close databases and flush logs, all with a time limit. Mention keep-alive connections, since <code>server.close()</code> can wait for them.
</details>

<details><summary>10. What is <code>AsyncLocalStorage</code>?</summary>

Storage that follows an asynchronous call chain. It is used for request IDs and tracing. Avoid hiding business data in it, because dependencies become invisible.
</details>

<details><summary>11. Liveness or readiness?</summary>

Liveness failing means restart. Readiness failing means stop sending traffic. If liveness checks the database, a database outage makes the platform restart every healthy instance, which makes things worse.
</details>

## Advanced

<details><summary>12. When does raising <code>UV_THREADPOOL_SIZE</code> help?</summary>

When threads mostly wait, as with slow disks. For CPU-bound hashing, more threads than cores only compete. It must be set before the process starts, and you should first confirm that the pool is the bottleneck.
</details>

<details><summary>13. Design a worker pool. What can go wrong?</summary>

Cover: fixed size near the core count, a bounded queue with refusal, one task per worker, failing only the affected task when a worker crashes, replacing it without a restart loop, timeouts that terminate the worker, the cost of copying messages, and clean shutdown.
</details>

<details><summary>14. Why might memory be killed at 1 GB when the heap shows 400 MB?</summary>

The platform limits total resident memory, which includes buffers, stacks, compiled code and native libraries. Compare <code>rss</code>, <code>heapUsed</code> and <code>external</code>. Allocator fragmentation can also keep <code>rss</code> high.
</details>

<details><summary>15. How do you reduce supply-chain risk?</summary>

Fewer dependencies, lock files with <code>npm ci</code>, restricted install scripts, a delay before adopting new releases, automated alerts, minimal secrets in CI, and limited runtime permissions so that a compromise has little reach.
</details>

<details><summary>16. What does "microtasks run between callbacks" imply for fairness?</summary>

All queued microtasks finish before the loop moves on. Long promise chains with no real I/O delay other requests just like a loop does. Yield with <code>setImmediate</code>.
</details>

## Scenario-based

<details><summary>17. After scaling from one to four instances, users are randomly logged out.</summary>

Sessions are in one process's memory. Move them to Redis. Sticky sessions hide the problem, but users still lose sessions on every deploy. Then look for other in-memory state, such as rate limits and caches.
</details>

<details><summary>18. Every deploy causes a burst of 502 errors.</summary>

Requests are cut off or sent to a stopping instance. Check that <code>SIGTERM</code> reaches Node.js, that readiness fails first with a delay for the load balancer, that current requests finish, and that keep-alive timeouts are ordered correctly.
</details>

<details><summary>19. A nightly job runs four times.</summary>

The timer exists in all four instances. Use one scheduler service, a platform schedule, or a distributed lock. Make the job idempotent too, because locks can fail.
</details>

## Debugging

<details><summary>20. A script finishes its work but does not exit. Why?</summary>

Something is still open: a database connection, server or timer. Close it, or <code>unref()</code> background timers. <code>process.getActiveResourcesInfo()</code> lists candidates. Calling <code>process.exit()</code> hides the cause.
</details>

<details><summary>21. <code>npm run dev</code> behaves differently from the same command typed by hand.</summary>

npm adds <code>node_modules/.bin</code> folders, including those of parent folders, to the front of PATH, so another version of a tool, or of Node.js itself, may run. Compare <code>npm exec -c "node -v"</code> with <code>node -v</code>.
</details>

<details><summary>22. What is wrong here?</summary>

```ts
if (process.env.ENABLE_PAYMENTS) startPayments();
```

<code>ENABLE_PAYMENTS=false</code> still starts them, because the text "false" is truthy. Parse it with a schema.
</details>

<details><summary>23. The build works, but production fails with "Cannot find module ./workers/primes.mjs".</summary>

<code>tsc</code> emits only what it compiles, so other files must be copied to the output. Test the built version in CI, not just the source.
</details>

## Coding

| Task | Time | Reference |
| --- | --- | --- |
| Atomic file write | 15 min | [files.ts](code/src/lib/files.ts) |
| Safe path resolution | 15 min | [files.ts](code/src/lib/files.ts) |
| Fixed-size worker pool | 45 min | [worker-pool.ts](code/src/lib/worker-pool.ts) |
| HTTP server with graceful shutdown | 30 min | [service.ts](code/src/lib/service.ts) |

## Architecture

<details><summary>24. Reports need 30 seconds of CPU. The API must stay fast. Design it.</summary>

Accept the request, store a job and return 202. A separate worker service takes jobs from a queue, writes the result to object storage and notifies the user. The API and workers scale separately. A thread pool in the API would protect the event loop, but still compete for the same CPU and lose jobs on deploy.
</details>

<details><summary>25. When would you not choose Node.js?</summary>

For services dominated by heavy computation, such as numerical work or video encoding, Go, Rust, or Python with native libraries may fit better. Node.js is strong for I/O-heavy APIs, real-time features and teams sharing TypeScript. A mixed system is common: Node.js at the edge, specialised workers behind a queue.
</details>

[Back to the module](README.md) · [Track your progress](../PROGRESS.md)
