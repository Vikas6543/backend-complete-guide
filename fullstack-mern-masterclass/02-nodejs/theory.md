# Module 2 theory, part 1: how Node.js works

Lessons 1 to 7. Running a service is in [part 2](theory-operations.md). Timings come from one machine; yours will differ, but the pattern should not.

---

## Lesson 1: Architecture, V8 and libuv

**In simple terms.** V8 runs your JavaScript. libuv waits for the outside world. Node.js joins them and adds modules such as `fs` and `http`.

```mermaid
flowchart TD
  A["Your code"] --> N["Node.js API: fs, http, crypto"]
  N --> V["V8<br/>compile, run, collect garbage"]
  N --> B["C++ bindings"] --> U["libuv"]
  U --> K["Operating system<br/>epoll, kqueue, IOCP<br/>network sockets"]
  U --> T["Thread pool, 4 by default<br/>files, dns.lookup, hashing, zlib"]
```

**Why it matters.** "Node.js is single-threaded" is only true of your JavaScript. Some work goes to the operating system and needs no thread. Other work uses a small pool that can fill up.

**V8 in one paragraph.** It compiles source to bytecode, interprets that, and recompiles frequently used functions to machine code based on the types it has seen. If those types change, it discards the optimised version. In practice: keep object shapes consistent in hot code, and do not tune anything else until a profile tells you to.

**The thread pool, observed.** From [01-thread-pool.ts](code/src/01-thread-pool.ts), five password hashes started together:

```text
job 1 finished at 601ms
job 2 finished at 607ms
job 3 finished at 612ms
job 4 finished at 619ms
job 5 finished at 1033ms
```

Four run at once. The fifth waits for a thread, even though the main thread is idle.

**Real-world effect.** A wave of logins fills the pool with hashing. File reads and `dns.lookup` use the same pool, so unrelated features slow down while CPU graphs of the main thread look calm.

**Tuning.** `UV_THREADPOOL_SIZE` can be raised, set before the process starts. It helps when threads mostly wait on disk. It does not add CPU cores, so for hashing, going far past the core count only adds switching.

**Common mistakes**

- Believing that async means "runs in another thread". Network I/O normally does not.
- Believing that wrapping a loop in a `Promise` makes it non-blocking.

**Try it.** Run the example with `UV_THREADPOOL_SIZE` set to 2 and to 8. Predict first.

**Interview check.** Which of these use the thread pool: a TCP socket, `fs.readFile`, `dns.lookup`, `bcrypt`? *(All except the socket.)*

---

## Lesson 2: Event loop phases and non-blocking I/O

**In simple terms.** The loop visits a fixed set of stations. At each one it runs the callbacks that are ready.

```mermaid
flowchart LR
  T["Timers"] --> P["Pending"] --> PO["Poll<br/>new I/O events"] --> C["Check<br/>setImmediate"] --> CL["Close"] --> T
```

**How it works internally.** In the *poll* phase libuv asks the operating system which sockets are ready. If nothing else is scheduled it sleeps there, using almost no CPU. If a timer is due soon, it sleeps only until then.

From [02-loop-phases.ts](code/src/02-loop-phases.ts):

```text
poll:   file read callback
check:  setImmediate
  between callbacks: nextTick
  between callbacks: promise
check:  second setImmediate
timers: setTimeout 0
```

Two things to see: `check` comes straight after `poll`, and microtasks run between two callbacks of the *same* phase.

**Event-driven architecture.** An HTTP server registers interest in "a request arrived" and does nothing until it happens. One thread holds thousands of idle connections because an idle connection is only a small record, not a waiting thread.

**Compared with thread-per-request servers**

| | Node.js | Thread per request |
| --- | --- | --- |
| Many slow connections | Cheap | Memory per thread |
| CPU-heavy requests | Blocks others unless moved away | Natural fit |
| Shared-state bugs | Only across `await` | Across any two instructions |

**What keeps a process alive?** Active handles: servers, sockets, timers. A script that will not exit has one open. `timer.unref()` says "do not stay alive for this".

**Common mistake.** Using `process.nextTick` to be "faster". Prefer `queueMicrotask`, or `setImmediate` if you want to let I/O through.

**Try it.** Replace the inner `Promise.resolve().then` with an endless chain of promises. Does the second `setImmediate` ever run?

**Interview check.** In which phase does Node.js wait when idle?

---

## Lesson 3: CommonJS vs ES modules

**In simple terms.** Two systems for splitting code into files. CommonJS (`require`) is the original. ES modules (`import`) are the language standard. Use ES modules for new work.

| | CommonJS | ES modules |
| --- | --- | --- |
| Loading | Synchronous, when the line runs | Parsed and linked first, then run |
| Exports | One object; destructuring copies values | Live, read-only bindings |
| Top-level `await` | No | Yes |
| Current folder | `__dirname` | `import.meta.dirname` |
| File extension in relative paths | Optional | Required |

**How Node.js decides.** `.mjs` is always ESM and `.cjs` always CommonJS. For `.js` it reads `"type"` in the nearest `package.json`. State it explicitly.

**Using them together**

- ESM can import CommonJS. The default import is `module.exports`.
- CommonJS can `require()` an ES module in current Node.js versions, if nothing in that module uses top-level `await`. Otherwise use `await import()`.

**Caching.** A module is evaluated once per process and then shared. That is why exporting one database client from a file gives you a singleton, and also why module state is shared by all requests.

**Circular imports.** File A imports B, which imports A. In ESM, using a `const` too early throws a `ReferenceError`. In CommonJS you silently get a half-filled object. The fix is nearly always structural: move the shared part to a third file.

```mermaid
flowchart LR
  A["orders.ts"] --> B["users.ts"]
  B --> A
  A2["orders.ts"] --> C["shared.ts"]
  B2["users.ts"] --> C
```

**Common mistakes**

- Forgetting the extension in relative ESM imports.
- `require` in an ES module. Use `createRequire` if you truly need it.
- Loading a CommonJS and an ESM copy of the same package, which gives two sets of state and breaks `instanceof`.

**Try it.** Create a circular import with `export const` and read the error.

**Interview check.** What is a live binding?

---

## Lesson 4: File system and production streams

**In simple terms.** Use `node:fs/promises`. Use streams when the size is large or unknown. Expect that the file changes between two calls.

**Do not check first.** `if (exists) read` has a gap in which another process can delete the file. Try the operation and handle the failure by its `code`:

```ts
try {
  return await readFile(file, 'utf8');
} catch (error) {
  if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
  throw error;
}
```

**Atomic writes.** If the process dies during `writeFile`, the file is left half written. [files.ts](code/src/lib/files.ts) writes a temporary file, then renames it.

```mermaid
sequenceDiagram
  participant A as App
  participant D as Folder
  A->>D: write settings.json.UUID.tmp
  A->>D: sync to disk
  A->>D: rename over settings.json
  Note over D: Readers see the old or the new file
```

The temporary file must be in the same folder, because a rename across file systems is not atomic. On Windows a rename can fail while another program has the target open.

**Path traversal.** Never join user input to a folder and trust the result. `resolveInside` rejects anything that escapes:

```text
invoices/1.pdf   -> invoices/1.pdf
..notes/a.txt    -> ..notes/a.txt
../../etc/passwd -> Path is outside the allowed folder
```

Checking `full.startsWith(root)` is a well-known bug: `/uploads-old` starts with `/uploads`. This function also does not follow symbolic links; if users can create links, compare `realpath` results. The better design is to store files under generated IDs, so users never supply paths.

**Streams in production**

- Set the response type and length before you start sending.
- If the client disconnects, stop reading. `pipeline(source, res)` does this.
- After the first byte the status is fixed. On a later error, destroy the connection so the client knows the file is incomplete.
- Every open file uses a descriptor. `EMFILE` means too many: limit concurrency or find the leak.

**In production.** Container disks usually disappear on restart. Keep user files in object storage (Modules 9 and 14).

**Try it.** Write a test in which 20 concurrent `atomicWriteFile` calls hit one file. What should be true afterwards? On Windows, what else might you see?

**Interview check.** Why is "check, then use" unsafe?

---

## Lesson 5: Process and child processes

**In simple terms.** `process` is your own running program. A child process is another program you start, such as ffmpeg.

**Worth knowing on `process`**

| Item | Use |
| --- | --- |
| `process.env` | Configuration (Lesson 8) |
| `process.exitCode = 1` | Report failure, but let pending output finish |
| `process.exit()` | Stop immediately; may cut off logs |
| `process.on('SIGTERM')` | Graceful shutdown |
| `process.memoryUsage()` | Memory metrics |

**Choosing a method**

| Method | Shell | Output | Use |
| --- | --- | --- | --- |
| `spawn` | No | Stream | Long-running or large output |
| `execFile` | No | Buffered | Short commands |
| `exec` | **Yes** | Buffered | Avoid with any outside input |
| `fork` | No | Message channel | Another Node.js script |

**Security: command injection.** `exec('convert ' + name)` passes text to a shell. The name `a.png; rm -rf ~` runs a second command. With `execFile` arguments are data:

```text
argument: report.txt; echo hacked
```

Input beginning with `-` can still be read as an *option* by the program. Put `--` before it where supported, and validate against an allowlist. On Windows, `.bat` and `.cmd` files involve a shell, so treat them with the same suspicion.

**Always** set a `timeout`, cap the output with `maxBuffer`, consume or ignore the output streams (a full pipe makes the child hang), and limit how many children run at once.

**Try it.** Make a child print 100 MB. Run it using `execFile`, then `spawn`.

**Interview check.** `spawn` or `exec` for converting an uploaded video? Give two reasons.

---

## Lesson 6: Worker threads

**In simple terms.** A worker is a second JavaScript thread in the same process, with its own event loop and memory. Use it for heavy calculation.

```mermaid
flowchart LR
  R["Requests"] --> M["Main thread"]
  M -->|"postMessage: copy"| Q["Bounded queue"]
  Q --> W1["Worker 1"]
  Q --> W2["Worker 2"]
  W1 -->|"result"| M
  W2 -->|"result"| M
```

**How data moves.** Messages are *copied* using structured clone. A 200 MB object is copied, which costs time on both sides. `ArrayBuffer` can be *transferred* without copying, and `SharedArrayBuffer` shares memory but needs `Atomics`. Functions cannot be sent.

**Use a pool.** Starting a worker takes time and several megabytes. [worker-pool.ts](code/src/lib/worker-pool.ts) starts a fixed number and reuses them. Read it for three production details:

1. **The queue is bounded.** Under overload it refuses work, which you turn into a 503. An unbounded queue just moves the crash to later.
2. **A crash fails one task.** The worker is replaced and the rest of the queue continues.
3. **A worker that crashes while idle is not replaced.** Otherwise a broken file would restart forever.

From [06-worker-threads.ts](code/src/06-worker-threads.ts), four CPU-heavy jobs:

```text
primes: 148933 x 4
took 956ms, worst main-thread delay 20ms
```

The main thread stayed free to answer requests. For real projects, consider the maintained library [Piscina](https://github.com/piscinajs/piscina); the version here exists so you understand one.

**When not to use workers.** For database or HTTP calls: they are already non-blocking, and a worker only adds cost. For long jobs that must survive a restart: use a queue (Module 7).

**Common mistakes**

- More workers than CPU cores.
- Assuming module variables are shared. Each worker has its own copy.
- Forgetting that a compiled build must include the worker file. `tsc` does not copy plain `.mjs` files, so this module has [copy-assets.mjs](code/scripts/copy-assets.mjs).

**Try it.** Set the pool size to 1, 2, 4 and 16 and chart the total time. Where does it stop improving?

**Interview check.** Worker thread or child process? *(Same process and cheap messages, versus full isolation and any language.)*

---

## Lesson 7: Cluster and scaling processes

**In simple terms.** One Node.js process mostly uses one core. `cluster` runs several copies that share a port.

```mermaid
flowchart TD
  C["Clients"] --> P["Primary process<br/>accepts connections"]
  P --> A["Worker 1<br/>own memory"]
  P --> B["Worker 2<br/>own memory"]
  A --> R["Redis or database<br/>shared state"]
  B --> R
```

From [07-cluster.ts](code/src/07-cluster.ts), after ten requests:

```text
each worker counted only its own visits: [ 5, 5 ]
```

**That is the main lesson.** Anything in memory (sessions, rate-limit counters, caches) differs per process. It belongs in Redis or the database. The same is true for any second server.

**A platform detail.** Round robin is the default everywhere except Windows, where the operating system decides. The first version of this example sent all ten requests to one worker on Windows, until it set `cluster.schedulingPolicy`.

**Do you need it?**

| Where you deploy | Recommendation |
| --- | --- |
| Containers (ECS, Kubernetes) | One process per container; run more containers |
| One virtual machine | `cluster`, or PM2, which is built on it |

With containers the platform already restarts, balances and scales, so `cluster` is **optional** knowledge for most teams. It remains a common interview topic.

| | Worker threads | Cluster |
| --- | --- | --- |
| Goal | Keep one process responsive under CPU work | Handle more requests |
| Memory | Separate heaps, one process | Separate processes |
| Crash | An uncaught error ends the worker | Ends one process |
| Shares a server port | No | Yes |

**Common mistakes**

- Running a scheduled job in every worker, so it runs several times. Use a lock or a separate scheduler.
- WebSocket fallbacks without sticky sessions (Module 8).
- Forgetting that eight processes with a pool of 100 open 800 database connections.

**Try it.** Kill one worker mid-run. Add code to replace it, with a delay if it keeps crashing.

**Interview check.** You move from one instance to four, and users are randomly logged out. Why?

---

## Official documentation

- [Event loop guide](https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick) · [Don't block the event loop](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop)
- [libuv design](https://docs.libuv.org/en/v1.x/design.html)
- API: [ES modules](https://nodejs.org/api/esm.html) · [File system](https://nodejs.org/api/fs.html) · [Child process](https://nodejs.org/api/child_process.html) · [Worker threads](https://nodejs.org/api/worker_threads.html) · [Cluster](https://nodejs.org/api/cluster.html)

[Continue to part 2](theory-operations.md)
