# Module 1: production guide

What changes when this code has real users.

## Signals to watch

| Signal | Suggests | First step |
| --- | --- | --- |
| Event-loop delay rises, CPU high | Blocking code | CPU profile |
| All endpoints slow, CPU low | Exhausted pool or slow dependency | Check pool wait time and dependency latency |
| Memory floor rises steadily | Leak | Compare two heap snapshots |
| `rss` rises, `heapUsed` flat | Buffers or native memory | Check streams and `external` |
| Restarts with exit code 137 | Killed, usually for memory | Compare the V8 limit with the container limit |
| Exits after an unhandled rejection | Floating promise | Read the stack, add the lint rule |

A minimal loop-delay monitor:

```ts
import { monitorEventLoopDelay } from 'node:perf_hooks';

const delay = monitorEventLoopDelay({ resolution: 20 });
delay.enable();
setInterval(() => {
  logger.info({ loopDelayP99Ms: delay.percentile(99) / 1e6 }, 'event loop');
  delay.reset();
}, 10_000).unref(); // do not keep the process alive for this
```

## Graceful shutdown

Every deployment stops your process. Without handling, requests in progress are cut off.

```mermaid
sequenceDiagram
  participant P as Platform
  participant A as App
  P->>A: SIGTERM
  A->>A: stop accepting connections
  A->>A: finish current requests
  A->>A: close database, flush logs
  A-->>P: exit 0
  Note over P,A: SIGKILL if this takes too long
```

```ts
let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  setTimeout(() => process.exit(1), 10_000).unref(); // hard limit

  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  await database.close();
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    shutdown(signal).then(() => process.exit(0), () => process.exit(1));
  });
}
```

Also answer with `Connection: close` while shutting down. Otherwise a keep-alive connection can delay `server.close()` by several seconds; Module 2 shows this in a test.

Keep your hard limit shorter than the platform's grace period. Windows does not deliver `SIGTERM` the way Linux does, so test this in a container (Module 12).

## Build and run

- CI runs `npm ci`, the type check, tests and the build, in that order or in parallel.
- Production runs compiled JavaScript with `node --enable-source-maps`.
- Use an LTS release of Node.js, with the same major version locally, in CI and in production.
- Commit `package-lock.json`.

## Incident example: the export button

**10:02.** Alerts report that *all* endpoints are slow. CPU is at 100% on one instance.

**10:05.** Database latency is normal. Event-loop p99 delay is 4 seconds.

**10:09.** A CPU profile shows most time in `JSON.stringify`, called from a new "export all orders" endpoint. One large customer is clicking it repeatedly.

**Mitigation.** Disable the endpoint with a feature flag. Service recovers within a minute.

**Proper fix.** Page through the orders and stream them out. For the largest customers, generate the file in a background job and send a link.

**Why it was missed.** The test account had 20 orders.

**Follow-up.** Alert on event-loop delay, set maximum page sizes, and add a large customer to the staging data.

The point is not the bug but the order of work: **stop the damage, then find the cause, then prevent a repeat.**

## Readiness checklist

- [ ] Strict type check and tests run in CI
- [ ] Inputs validated, body size limited
- [ ] Timeouts on all outgoing calls
- [ ] Graceful shutdown tested in a container
- [ ] Event-loop delay and `rss` on a dashboard
- [ ] Source maps enabled
- [ ] No secrets or personal data in logs

[Next: interview questions](interview-questions.md)
