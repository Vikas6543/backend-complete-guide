# Cheat sheet: Module 2

**Where work runs:** JavaScript → main thread · sockets → operating system · files, `dns.lookup`, hashing, zlib → thread pool (4).

| Need | Use |
| --- | --- |
| Wait for I/O | `async`/`await` |
| CPU work, result needed now | Worker pool |
| CPU work, can wait | Queue and separate worker service |
| Run another program | `execFile` or `spawn`, array arguments, timeout |
| More throughput | More containers (or `cluster` on one machine) |
| Safe file replacement | Write temporary file, then `rename` |
| Request ID everywhere | `AsyncLocalStorage` |

| Command | Purpose |
| --- | --- |
| `node --env-file=.env app.js` | Load local settings |
| `node --cpu-prof app.js` | CPU profile |
| `node --inspect app.js` | Debugger and heap snapshots |
| `node --trace-warnings app.js` | Origin of a warning |
| `node --enable-source-maps dist/app.js` | Readable stack traces |
| `npm ci` | Exact install |
| `npm explain <pkg>` | Why a package is installed |
| `npm exec -c "node -v"` | Node.js version npm scripts use |

**Shutdown:** readiness 503 → wait for the balancer → `server.close()` with `Connection: close` → pools and database → logs → exit.

**Memory:** `rss` high and heap flat = buffers or native · exit 137 = killed for memory · rising floor = leak.
