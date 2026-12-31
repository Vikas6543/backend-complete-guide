# Module 6: best practices

## Rules

| Do | Avoid | Because |
| --- | --- | --- |
| Start with a modular monolith | Microservices on day one | Borders are guesses at first, and a wrong guess is cheap to fix inside one codebase |
| Folders per feature | `controllers/`, `services/`, `models/` with 40 files each | One change should stay in one place |
| One public file per module | Imports into its inside | Otherwise nothing can be changed safely |
| Each module owns its data | Shared collections | Hidden coupling |
| Test the borders | Trusting a diagram | Diagrams do not fail a build |
| Layers where rules are complicated | The same layers everywhere | Empty layers cost time |
| Pass dependencies in | `getInstance()`, imports of the database | Tests, clarity |
| Contract tests for fakes | Fakes that only look similar | They hide real bugs |
| Outbox for important events | Save, then publish | Events get lost |
| Idempotent receivers | "It is delivered once" | It is not |
| Timeout on every call | Defaults | One slow service stops all |
| Business rules in services | Rules in the gateway | A new monolith at the entrance |

## Common mistakes

- An interface for every class, with one implementation each.
- A generic `BaseRepository` that only renames Mongoose methods.
- `shared/` or `utils/` that contains half of the business logic.
- Two services with one database.
- Retries at every level.
- Events used where an answer is needed.
- No one looks at the dead-letter queue.
- Patterns added because an interview might ask.

## Essential, useful, optional

| Level | Items |
| --- | --- |
| Essential | Layers, services without HTTP, DI by constructor or function, timeouts, idempotency |
| Useful | Modular monolith with boundary tests, domain objects, outbox, ADRs |
| Depends | Clean architecture per module, DI container, orchestration engines |
| Often unnecessary | Microservices, event sourcing, full CQRS |

## Review checklist

- [ ] Can I say in one sentence what this module is responsible for?
- [ ] Does it import another module only through `index.ts`?
- [ ] Is there a rule in a controller?
- [ ] What happens if the process stops between these two lines?
- [ ] What happens if this message arrives twice, late, or never?
- [ ] Does every network call have a timeout, and a plan for failure?
- [ ] Would the code be simpler without this abstraction?

[Next: production guide](production-guide.md)
