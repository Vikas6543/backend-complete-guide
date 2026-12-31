# Module 2: best practices

## Rules

| Do | Avoid | Because |
| --- | --- | --- |
| Validate config at startup | `process.env` across the code | Failures appear at deploy, not at midnight |
| `execFile` with an array | `exec` with a built string | Command injection |
| Handle `ENOENT` when it occurs | `existsSync` first | Race, and it blocks |
| Write, then rename | Overwriting in place | Half-written files after a crash |
| A bounded worker pool | A new worker per request | Startup cost, no limit |
| State in Redis or a database | State in module variables | Breaks with a second process |
| `npm ci` in CI | `npm install` in CI | Unrepeatable builds |
| JSON logs with a request ID | `console.log` sentences | Cannot be searched |
| `process.exitCode` | `process.exit()` with work pending | Lost logs |
| Profile, then fix | Optimising by instinct | Usually the wrong target |

## Common mistakes

- Using worker threads for database calls.
- Raising `UV_THREADPOOL_SIZE`, memory limits or listener limits before understanding the cause.
- Logging whole request objects.
- Running timers in every instance when the job should happen once.
- Treating `npm audit` as either noise or an emergency, without checking reachability.

## Essential, useful, optional

| Level | Items |
| --- | --- |
| Essential | Thread pool, ES modules, config validation, structured logs, graceful shutdown, lock files, CPU profiles |
| Useful | Worker threads, `AsyncLocalStorage`, heap snapshots, `exports` |
| Optional | `cluster` (if you use containers), the permission model, native addons |

## Review checklist

- [ ] Is any CPU-heavy or synchronous call reachable from a request?
- [ ] Does every queue, cache, body and process count have a limit?
- [ ] Would this still work with three instances?
- [ ] Does startup fail clearly when configuration is wrong?
- [ ] Are files and paths safe from user input?
- [ ] Are secrets absent from logs and errors?
- [ ] Is each new dependency worth its cost?

[Next: production guide](production-guide.md)
