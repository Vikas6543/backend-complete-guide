# Module 2: practical examples

Run from the [code](code) folder with `npm run ex <file>`.

| File | Predict before running |
| --- | --- |
| [01-thread-pool.ts](code/src/01-thread-pool.ts) | When does job 5 finish? |
| [02-loop-phases.ts](code/src/02-loop-phases.ts) | Where do the microtasks appear? |
| [03-modules.ts](code/src/03-modules.ts) | Is `count` 0 or 1 after `increment()`? |
| [04-files.ts](code/src/04-files.ts) | Which of the three paths is refused? |
| [05-child-process.ts](code/src/05-child-process.ts) | Does `; echo hacked` run? |
| [06-worker-threads.ts](code/src/06-worker-threads.ts) | How long is the main thread blocked? |
| [07-cluster.ts](code/src/07-cluster.ts) | What does each worker's counter show? |
| [08-config.ts](code/src/08-config.ts) | How many problems are reported at once? |
| [09-logging.ts](code/src/09-logging.ts) | Where does the request ID come from? |
| [10-performance.ts](code/src/10-performance.ts) | How large is the difference? |
| [11-leak.ts](code/src/11-leak.ts) (add `-- --expose-gc` before the file) | What is retained, and by whom? |
| [12-permissions.ts](code/src/12-permissions.ts) | What fails with `--permission`? |

## Walkthrough: a complete small service

[13-service.ts](code/src/13-service.ts) combines the module: validated config, structured logs, a worker pool, health checks and shutdown.

```mermaid
flowchart TD
  M["13-service.ts<br/>wires everything, handles signals"] --> C["config.ts"]
  M --> L["logger.ts"]
  M --> P["worker-pool.ts"]
  M --> S["service.ts<br/>routes and shutdown"]
  S --> L
  S --> P
  P --> W["primes.mjs x 2"]
```

Start it in Bash:

```bash
SESSION_SECRET=$(node -p "'x'.repeat(32)") npm run ex src/13-service.ts
```

Or in PowerShell:

```powershell
$env:SESSION_SECRET = 'x' * 32
npm run ex src/13-service.ts
```

Then, in another terminal:

```bash
curl "http://localhost:3000/primes?limit=5000000"
curl http://localhost:3000/livez
```

`/livez` answers at once even while `/primes` is calculating.

### Design points

1. **Only the entry file touches the outside world.** It reads the environment, opens the port and listens for signals. `service.ts` receives what it needs, so tests can start several copies.
2. **Liveness and readiness differ.** `/livez` asks "should this process be restarted?" `/readyz` asks "should it receive traffic?" During shutdown it is alive but not ready.
3. **`limit` has a maximum.** Without one, a single request could occupy a worker for hours.
4. **Request IDs from callers are checked** before they reach the logs.

### A bug the shutdown test exposed

The first version passed every test, but the shutdown test took almost four seconds. `server.close()` drops connections that are idle *at that moment*. The connection in use became idle just afterwards, and stayed open until its keep-alive timeout.

The fix is one header: while stopping, answer with `Connection: close`. The test now also asserts that shutdown finishes within a second of the last response. A slow test is often reporting a real problem.

[Next: exercises](exercises.md)
