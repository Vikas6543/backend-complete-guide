# Module 2: Node.js – Complete Backend Development

> **Status: written.** All code in `code/` is type-checked and has been run on Node.js 24.

- **Phase:** 1 (Runtime and API foundations)
- **Estimated time:** 30 hours
- **Prerequisites:** Module 1, especially the event loop, streams and error handling

Module 1 explained the language. This one explains the program that runs it: where work actually happens, how to use more than one CPU core, and how to configure, observe, speed up and protect a service.

## Outcomes

1. Say which thread any piece of work runs on.
2. Choose between async I/O, a child process, a worker thread and several processes.
3. Read, write and serve files without races or path traversal.
4. Start with validated configuration and stop without dropping requests.
5. Diagnose a slow or leaking service using evidence.
6. Reduce the damage a malicious dependency can do.

## Lessons

| # | Lesson | Code |
| --- | --- | --- |
| 1 | [Architecture, V8 and libuv](theory.md#lesson-1-architecture-v8-and-libuv) | [01](code/src/01-thread-pool.ts) |
| 2 | [Event loop phases and non-blocking I/O](theory.md#lesson-2-event-loop-phases-and-non-blocking-io) | [02](code/src/02-loop-phases.ts) |
| 3 | [CommonJS vs ES modules](theory.md#lesson-3-commonjs-vs-es-modules) | [03](code/src/03-modules.ts) |
| 4 | [File system and production streams](theory.md#lesson-4-file-system-and-production-streams) | [04](code/src/04-files.ts), [files](code/src/lib/files.ts) |
| 5 | [Process and child processes](theory.md#lesson-5-process-and-child-processes) | [05](code/src/05-child-process.ts) |
| 6 | [Worker threads](theory.md#lesson-6-worker-threads) | [06](code/src/06-worker-threads.ts), [pool](code/src/lib/worker-pool.ts) |
| 7 | [Cluster and scaling processes](theory.md#lesson-7-cluster-and-scaling-processes) | [07](code/src/07-cluster.ts) |
| 8 | [Environment variables and configuration](theory-operations.md#lesson-8-environment-variables-and-configuration) | [08](code/src/08-config.ts), [config](code/src/lib/config.ts) |
| 9 | [npm and dependency management](theory-operations.md#lesson-9-npm-and-dependency-management) | [package.json](code/package.json) |
| 10 | [Creating reusable modules](theory-operations.md#lesson-10-creating-reusable-modules) | – |
| 11 | [Logging and debugging](theory-operations.md#lesson-11-logging-and-debugging) | [09](code/src/09-logging.ts), [logger](code/src/lib/logger.ts) |
| 12 | [Performance optimization](theory-operations.md#lesson-12-performance-optimization) | [10](code/src/10-performance.ts) |
| 13 | [Memory leaks](theory-operations.md#lesson-13-memory-leaks) | [11](code/src/11-leak.ts) |
| 14 | [Security best practices](theory-operations.md#lesson-14-security-best-practices) | [12](code/src/12-permissions.ts) |

Then: [practical examples](practical-examples.md) → [exercises and mini project](exercises.md) → [best practices](best-practices.md) → [production guide](production-guide.md) → [interview questions](interview-questions.md)

## Setup

```bash
cd code
npm install
npm run typecheck
npm test
npm run ex src/01-thread-pool.ts
```

If npm reports the wrong Node.js version, see [Troubleshooting](../01-javascript-typescript/README.md#troubleshooting). You can always call Node.js directly:

```bash
node --import tsx src/01-thread-pool.ts
node --import tsx --test test/lib.test.ts test/service.test.ts
```

## Before Module 3

You are ready when you can explain why a fifth password hash takes longer than the first four, when a worker thread is the wrong tool, and what must happen between `SIGTERM` and exit. Module 3 builds a full API with Express on top of this module's configuration, logging and shutdown code.

[Previous: Module 1](../01-javascript-typescript/README.md) · [Next: Module 3](../03-expressjs/README.md) · [Roadmap](../ROADMAP.md)
