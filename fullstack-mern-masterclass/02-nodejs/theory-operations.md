# Module 2 theory, part 2: running a Node.js service

Lessons 8 to 14. [Part 1](theory.md) covers internals.

---

## Lesson 8: Environment variables and configuration

**In simple terms.** The same build runs everywhere. Only its environment changes.

**The trap.** Every environment variable is a string or missing. `if (process.env.FEATURE)` is true for the text `"false"`. A missing value may only fail days later, on the first request that needs it.

**The solution.** Read and validate everything once at startup, then pass a typed object around. [config.ts](code/src/lib/config.ts) reports every problem together:

```text
Invalid environment:
  PORT: Invalid input: expected number, received NaN
  SESSION_SECRET: Too small: expected string to have >=32 characters
```

It prints names and reasons but **not values**, because startup logs are widely readable.

```mermaid
flowchart LR
  E["process.env<br/>strings"] --> S["Schema"]
  S -->|"valid"| C["Frozen, typed Config"] --> A["App starts"]
  S -->|"invalid"| X["Exit; deploy fails safely"]
```

**Why failing at startup is good.** The platform sees that the new version never became healthy, and keeps the old one running.

**Local development.** Node.js loads env files itself: `node --env-file=.env app.js`. Commit `.env.example` with fake values and ignore `.env`. If a secret is ever committed, **rotate it**. Deleting it in a later commit does not remove it from history.

**Common mistakes**

- `z.coerce.boolean()`, which turns `"false"` into `true`.
- Defaults for secrets, such as `?? 'dev-secret'`. One day that reaches production.
- `if (NODE_ENV === 'staging')` in business logic. Use a named setting for each behaviour.

**Try it.** Add `DATABASE_URL`, required in production only.

**Interview check.** Where do secrets live in production? *(A secrets manager, injected at runtime; Module 14.)*

---

## Lesson 9: npm and dependency management

**In simple terms.** `package.json` says which versions you *accept*. `package-lock.json` records which you *got*.

| Range | Accepts | |
| --- | --- | --- |
| `^4.6.7` | 4.6.7 up to, not including, 5.0.0 | Default |
| `~4.6.7` | 4.6.7 up to, not including, 4.7.0 | Patches only |
| `4.6.7` | Exactly that | Fully pinned |

For `0.x` versions `^0.45.3` only allows `0.45.x`, because anything may change before 1.0.

**`npm install` or `npm ci`?** `ci` installs exactly the lock file, fails if it disagrees with `package.json`, and starts from a clean folder. Use it in CI and image builds. **Always commit the lock file** for applications.

| Field | For |
| --- | --- |
| `dependencies` | Needed at runtime |
| `devDependencies` | Needed to build or test; omitted with `npm ci --omit=dev` |
| `peerDependencies` | The host app must supply it |
| `overrides` | Force a fixed version deep in the tree |

**Before adding a package:** could a few lines or a built-in do it? Is it maintained? How many packages does it bring? Does it run install scripts?

**How scripts find programs.** `npm run` puts `node_modules/.bin` from this folder *and every parent folder* ahead of your PATH. A package named `node` installed in a home folder therefore silently changes the Node.js version for every project beneath it. If a script behaves differently from the same command typed by hand, compare `npm exec -c "node -v"` with `node -v`.

**Updating.** Small and often. Let Renovate or Dependabot open pull requests, and let tests judge them. `npm audit` reports known problems; decide whether each one is reachable in your app instead of running `npm audit fix --force`, which may install breaking versions.

**npm, pnpm or Yarn?** npm is fine. pnpm is faster on large monorepos and stops you importing packages you did not declare. Use one per repository.

**Try it.** Run `npm explain zod` and `npm outdated` in this module.

**Interview check.** It works locally, but CI installs different versions. Why?

---

## Lesson 10: Creating reusable modules

**In simple terms.** A good module has a small public surface and hides the rest, whether it is a folder or an npm package.

**Controlling the surface.** `exports` in `package.json` lists what outsiders may import. Everything else is private.

```json
{
  "name": "@shop/config",
  "version": "1.2.0",
  "type": "module",
  "files": ["dist"],
  "exports": {
    ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" }
  }
}
```

**Design rules**

1. **No work on import.** Export `createLogger()`, not a logger that opens a file as soon as it is imported. Tests will thank you.
2. **Accept dependencies.** `createService({ logger, pool })` in [service.ts](code/src/lib/service.ts) lets tests pass a silent logger.
3. **Libraries never call `process.exit`** or read `process.env`. The application decides.
4. **Throw errors with stable codes.**

**Versioning.** Breaking change: major. New feature: minor. Fix: patch. Tightening an accepted input or renaming an error code is a breaking change too.

**Sharing code across apps.** Start with npm workspaces in one repository. Publish to a private registry only when separate teams need separate release schedules. Run `npm pack --dry-run` before publishing to see exactly which files would go out.

**Common mistake.** A `utils` or `common` package that everything depends on. Every change then touches every service. Prefer small packages with one purpose, and tolerate a little duplication.

**Try it.** Turn [config.ts](code/src/lib/config.ts) into a package that accepts any Zod schema.

**Interview check.** What does `exports` give you that `main` does not?

---

## Lesson 11: Logging and debugging

**In simple terms.** Logs are for a stranger at 3 a.m. who needs to find one request among millions. That may be you.

**Structured logs.** Write JSON with fields, not sentences. `{"sku":"A1","ms":42}` can be searched and charted.

| Level | Meaning |
| --- | --- |
| `fatal` | The process is stopping |
| `error` | An operation failed and someone should look |
| `warn` | Unusual but handled |
| `info` | Normal, significant events |
| `debug` | Detail, usually off in production |

If nobody would act on it, it is not an `error`.

**Following one request.** `AsyncLocalStorage` holds a value that follows a request through every `await`:

```mermaid
flowchart LR
  R["Request arrives<br/>id = req-1"] --> C["requestContext.run"] --> S["Service"] --> D["Database code"]
  C -.->|"id added to every log line"| L["Logger"]
  S -.-> L
  D -.-> L
```

In [09-logging.ts](code/src/09-logging.ts), `saveOrder` receives neither a logger nor an ID, yet:

```text
{"level":30,"service":"orders-api","requestId":"req-1","sku":"SKU-req-1","msg":"order saved"}
{"level":30,"service":"orders-api","requestId":"req-2","sku":"SKU-req-2","msg":"order saved"}
```

Keep the context small: IDs, not whole users. Passing important data as arguments is still clearer.

**Never log** passwords, tokens, cookies, full card numbers, or more personal data than you need. `redact` in [logger.ts](code/src/lib/logger.ts) is a safety net, and only covers the paths you list. Clean incoming request IDs as well: unchecked input lets people forge log entries.

**Why not `console.log`?** No levels, no structure, and it can be synchronous. Pino is a good default. Winston is widely used, and Module 16 compares them. Log to standard output and let the platform collect it.

**Debugging tools**

| Problem | Tool |
| --- | --- |
| Wrong value | `node --inspect-brk`, or the VS Code debugger |
| High CPU | `node --cpu-prof`; open the file in Chrome DevTools |
| Growing memory | Heap snapshots |
| Node.js or library internals | `NODE_DEBUG=http,net` |
| Where a warning started | `--trace-warnings` |

Never expose the inspector port publicly. It allows running any code. Use a tunnel.

**Method.** Reproduce, write down one theory, find the observation that would *disprove* it, change one thing, then add a test.

**Try it.** Log the full `req.headers` with a cookie present and extend the redaction until it is safe.

**Interview check.** How do you trace one user's failed checkout across three services?

---

## Lesson 12: Performance optimization

**In simple terms.** Measure, fix the largest cost, measure again. Guesses are usually wrong.

```mermaid
flowchart LR
  G["Set a target<br/>p95 under 200 ms"] --> M["Measure under load"] --> P["Profile"] --> F["Fix the largest cost"] --> M
```

**Percentiles, not averages.** If 95 requests take 50 ms and 5 take 4 s, the average is about 250 ms, which describes nobody. p99 matters more than it looks: a page making 20 calls has roughly an 18% chance of meeting at least one slowest-1% response.

**Where time usually goes, in order**

1. Database: missing index, or a query per item (N+1).
2. Calls made one after another that could run together.
3. No connection reuse.
4. Large responses.
5. Your own algorithm.
6. JavaScript micro-details, almost never.

**An algorithm example.** From [10-performance.ts](code/src/10-performance.ts), joining 5,000 orders to 5,000 users:

```text
find inside map: 21.6ms
lookup Map:      1.5ms
```

At 50 rows nobody notices. At 50,000 the first version needs up to 100 times longer than at 5,000, on the main thread.

**Load testing.** Use k6 or autocannon against an environment with realistic data. Run the load generator on another machine. Raise traffic until latency bends upwards; that point is your real capacity.

**Compression, caching, TLS.** Usually better done by the CDN or load balancer than by your Node.js process.

**Common mistakes**

- Benchmarking with an empty database.
- Timing one run, before V8 has warmed up.
- Caching a slow query instead of adding an index.

**Try it.** Record a CPU profile of `viaFind` with `--cpu-prof` and find it in the flame chart.

**Interview check.** An endpoint has p50 of 40 ms and p99 of 3 s. What does that suggest? *(Most requests are fine, so look at what differs: big customers, cache misses, pool waits, garbage collection.)*

---

## Lesson 13: Memory leaks

Module 1 explained reachability. Here is the server case and the method.

**A realistic leak.** From [11-leak.ts](code/src/11-leak.ts), 2,000 requests, each adding a listener to a long-lived emitter:

```text
fixed: +0MB, listeners: 0
leaky: +31MB, listeners: 2000
```

The leaky version calls `setMaxListeners(0)` "to silence a warning". That warning was the diagnosis.

**The fix** is cleanup in `finally`, so it also happens when the request fails.

**Is it a leak at all?**

| Memory graph | Meaning |
| --- | --- |
| Saw-tooth with a flat floor | Healthy |
| Rises, then stays level | Warm-up or caches filling |
| Floor climbs steadily with traffic | Leak |
| Sudden jump | One large request or query |

**Investigation**

```mermaid
flowchart TD
  A["Floor is climbing"] --> B{"heapUsed too?"}
  B -->|"yes"| C["Compare two heap snapshots<br/>follow Retainers"]
  B -->|"no, only rss"| D["Check external and arrayBuffers,<br/>then native modules"]
  C --> E["Find who holds the reference"]
  E --> F["Fix, replay load, confirm flat"]
```

`--heapsnapshot-signal=SIGUSR2` writes a snapshot on demand on Linux and macOS. It pauses the process and the file contains real user data, so take the instance out of rotation first and store the file carefully.

**Buying time.** Restarting instances one by one is a legitimate mitigation at 3 a.m. It is not the fix.

**Try it.** Remove `setMaxListeners(0)` and read the warning, using `--trace-warnings`.

**Interview check.** Memory grows only on one of six instances. What would you ask first? *(What is different about its traffic: a sticky client, a scheduled job, a long-lived connection?)*

---

## Lesson 14: Security best practices

**In simple terms.** Your process can read every file and secret its user can, and so can each of your dependencies. Reduce what there is to steal.

**In your code**

| Risk | Defence |
| --- | --- |
| Command injection | `execFile` or `spawn` with an argument array |
| Path traversal | Generated file names; `resolveInside` |
| Prototype pollution | Strict schemas (Module 1) |
| Slow regular expressions | Avoid nested repetition such as `(a+)+`; limit input length |
| Timing attacks on tokens | `crypto.timingSafeEqual` on equal-length hashes |
| Predictable tokens | `crypto.randomBytes` or `randomUUID`, never `Math.random` |
| Resource exhaustion | Limits on body size, queue length, and time |
| Running text as code | Never `eval` or `new Function`. `node:vm` is not a sandbox |

**In your dependencies.** Supply-chain attacks are real: a maintainer's account is taken over and a bad version is published.

- Commit the lock file and use `npm ci`.
- Consider `--ignore-scripts`, then allow the few packages that need install scripts.
- Do not adopt versions within hours of release, except for security fixes.
- Keep secrets out of build steps that do not need them.

**The permission model** denies access unless you allow it. From [12-permissions.ts](code/src/12-permissions.ts):

```text
no flags     -> file read | command ran
--permission -> ERR_ACCESS_DENIED FileSystemRead | ERR_ACCESS_DENIED ChildProcess
```

```bash
node --permission --allow-fs-read=./dist --allow-fs-read=./node_modules dist/app.js
```

It is an extra layer, **optional**, and the documentation is clear that it is not a full sandbox against malicious code. Also run as a non-root user in a container (Module 12) with minimal cloud permissions (Module 14).

**Stay supported.** Run an LTS release and install security updates promptly.

**Try it.** Write a function that compares two API keys safely. Why hash both first? *(It gives equal lengths, so `timingSafeEqual` works and length is not revealed.)*

**Interview check.** A popular package you use was compromised yesterday. What are your first five steps?

---

## Official documentation

- [Node.js security best practices](https://nodejs.org/en/learn/getting-started/security-best-practices) · [Permission model](https://nodejs.org/api/permissions.html)
- [Profiling](https://nodejs.org/en/learn/getting-started/profiling) · [Memory diagnostics](https://nodejs.org/en/learn/diagnostics/memory)
- [AsyncLocalStorage](https://nodejs.org/api/async_context.html) · [Packages and exports](https://nodejs.org/api/packages.html)
- [npm ci](https://docs.npmjs.com/cli/commands/npm-ci) · [package.json](https://docs.npmjs.com/cli/configuring-npm/package-json) · [Pino](https://getpino.io/)

[Next: practical examples](practical-examples.md)
