# Module 2: production guide

## Life of an instance

```mermaid
stateDiagram-v2
  [*] --> Starting
  Starting --> Ready: config valid, database connected
  Starting --> [*]: invalid config, exit 1
  Ready --> Draining: SIGTERM, readiness returns 503
  Draining --> [*]: requests done, resources closed
  Draining --> [*]: time limit reached, forced
```

**Shutdown order.** Fail readiness, stop accepting, finish requests, then close pools and databases. Closing the database first turns requests in progress into errors.

**The gap many teams miss.** After `SIGTERM`, a load balancer may keep sending traffic for several seconds, until it notices. In such environments keep serving normally for a short delay after failing readiness, and only then stop listening. The service in this module does not include that delay, because the right value depends on your load balancer.

**Keep-alive.** If the server closes idle connections sooner than the load balancer expects, the balancer may reuse a connection just as it closes, giving occasional 502s. Set `server.keepAliveTimeout` a little above the balancer's idle timeout.

## Memory in containers

| Container limit | Reasonable starting `--max-old-space-size` |
| --- | --- |
| 512 MB | About 350 |
| 1 GB | About 750 |
| 2 GB | About 1500 |

These are starting points to adjust from measurements. The remainder is for buffers, stacks and native code. Exit code 137 usually means the platform killed the process for memory, so nothing appears in your logs.

## Running it

```bash
npm ci
npm run build
npm prune --omit=dev
node --enable-source-maps dist/13-service.js
```

Start `node` directly, not through `npm start`. npm sits between the platform and your process and can interfere with signals.

## Metrics to collect

| Metric | Alert when |
| --- | --- |
| Request rate, error rate, p95 and p99 latency | Breaking your target |
| Event-loop delay p99 | Sustained above about 100 ms |
| `rss` and `heapUsed` | The floor keeps rising |
| Worker queue length and refusals | Refusals occur |
| Restarts | More than expected |

## Incident example: slow logins at 9 a.m.

**Symptom.** Every weekday at 9:00, logins take 6 seconds. So do image downloads. CPU is at 60%.

**First theory: the database.** Query times are normal. Rejected.

**Observation.** Only endpoints that use hashing, files, or new outgoing connections are slow. Those share the thread pool.

**Confirmation.** Reproduced in staging with 50 concurrent logins. Password hashing filled all four threads, and everything else queued.

**Fix.** Short term: more instances before 9:00. Then: tune the hashing cost to a deliberate target, limit concurrent hashes, serve images from the CDN, and set the pool size to match the cores.

**Lesson.** A calm main thread does not mean an idle process. Ask which *shared resource* the slow endpoints have in common.

## Readiness checklist

- [ ] Compiled output, no dev dependencies, LTS Node.js
- [ ] Config validated at startup, secrets injected at runtime
- [ ] `/livez` and `/readyz` are separate; liveness does not check the database
- [ ] `SIGTERM` tested with a request in progress
- [ ] V8 memory limit below the container limit
- [ ] JSON logs on standard output with request IDs
- [ ] Runs as a non-root user
- [ ] Load tested with realistic data

[Next: interview questions](interview-questions.md)
