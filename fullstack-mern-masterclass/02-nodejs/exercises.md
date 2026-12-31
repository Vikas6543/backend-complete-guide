# Module 2: exercises

## Exercise 1: where does it run? (15 min)

For each, answer: main thread, thread pool, or operating system?

1. `JSON.parse(bigString)`
2. `await fetch(url)`, waiting for the response
3. `await fs.promises.readFile(path)`
4. `crypto.pbkdf2Sync(...)`
5. `crypto.pbkdf2(...)`
6. `await collection.find().toArray()`, waiting, then decoding the result

<details><summary>Answers</summary>

1. Main. 2. Operating system (the DNS lookup before it may use the pool). 3. Thread pool. 4. Main, blocking everyone. 5. Thread pool. 6. Waiting is the operating system; decoding documents is the main thread, which is why returning 100,000 documents hurts even with a fast query.

</details>

## Exercise 2: choose the tool (15 min)

Choose async code, a worker thread, a child process, or a background queue.

1. Resize one avatar during upload
2. Fetch prices from five suppliers
3. Convert a 2 GB video using ffmpeg
4. Hash a password at login
5. Email 50,000 customers

<details><summary>Answers</summary>

1. Async: libraries such as `sharp` already work off the main thread. 2. Async, in parallel with timeouts. 3. A background queue, whose worker starts a child process. 4. Async: the library uses the thread pool. 5. A queue, with rate limiting and retries.

</details>

## Exercise 3: review this code (30 min)

Find at least six problems.

```ts
const PORT = process.env.PORT || 3000;
const debug = Boolean(process.env.DEBUG);
let hits = 0;

app.get('/thumb/:name', (req, res) => {
  hits++;
  const file = './uploads/' + req.params.name;
  if (fs.existsSync(file)) {
    exec(`convert ${file} -resize 100x100 /tmp/out.png`, () => {
      res.end(fs.readFileSync('/tmp/out.png'));
    });
  }
});
process.on('uncaughtException', (e) => console.log(e));
```

<details><summary>Answers</summary>

1. Command injection through `exec`.
2. Path traversal: an encoded slash in `name` can escape the folder.
3. `/tmp/out.png` is shared, so concurrent users receive each other's images.
4. No response when the file is missing, so the request hangs.
5. The error from `exec` is ignored, and there is no timeout.
6. `existsSync` and `readFileSync` block, and checking first is a race.
7. `DEBUG=false` turns debug on, because any non-empty string is truthy.
8. `hits` differs per process.
9. The process continues after an uncaught exception.
10. One child process per request, with no limit and no caching of the result.

</details>

## Exercise 4: add a timeout to the worker pool (60 min)

Extend [worker-pool.ts](code/src/lib/worker-pool.ts) with `run(input, { timeoutMs })`.

- A task that is still *queued* when time is up is removed.
- A task that is *running* must have its worker terminated and replaced. You cannot interrupt a busy loop any other way.
- Later tasks still succeed.

<details><summary>Hint</summary>Terminating a busy worker triggers the existing <code>exit</code> handler, which already replaces it and rejects the task. You mainly need a timer, a clear error, and to clear the timer on every path.</details>

## Exercise 5: profile it (45 min)

Add a `/slow` route to the service that joins two arrays of 20,000 items using `find`. Call it repeatedly, record a profile with `node --cpu-prof`, find the function, fix it, and write down the before and after numbers.

---

## Mini project: a file-hashing service

**Time:** 5 to 6 hours. Start from [service.ts](code/src/lib/service.ts).

**Scenario.** Before storing uploads, the shop needs each file's SHA-256 to detect duplicates. Files reach 1 GB.

**API**

| Endpoint | Behaviour |
| --- | --- |
| `POST /files` | Raw body. Store it and return `{ id, sha256, bytes, duplicate }` |
| `GET /files/:id` | Stream the file back |
| `GET /livez`, `GET /readyz` | Health |

**Requirements**

1. Constant memory: hash *while* writing to disk, in one pass.
2. Reject bodies above a configured limit with 413, and leave no partial file.
3. If the client disconnects, remove the temporary file.
4. Name files by hash. Clients never choose paths.
5. Two simultaneous uploads of one file must be safe.
6. Validated config, request IDs in all logs, graceful shutdown.
7. Tests for success, duplicate, too large, disconnect and unknown ID.

```mermaid
flowchart LR
  R["Request body"] --> L["Size limit"] --> H["Hash transform"] --> T["Temporary file"]
  T --> E{"Hash already stored?"}
  E -->|"no"| N["Rename to hash"]
  E -->|"yes"| D["Delete temporary file"]
```

**Think about first**

- Does hashing need a worker thread? *(Measure. Chunks are small, and the disk or network is usually slower than SHA-256.)*
- Why is renaming better than copying?
- Two containers cannot see each other's disks. What changes? *(Object storage, Module 14.)*

**Done when**

- [ ] A 1 GB upload leaves `rss` nearly flat
- [ ] Killing the client mid-upload leaves no files behind
- [ ] Shutdown during an upload lets it finish, within the time limit
- [ ] You can explain each limit you chose

There is no reference solution for this one: use the checklist and your tests, then ask for a review of your code.

[Next: best practices](best-practices.md)
