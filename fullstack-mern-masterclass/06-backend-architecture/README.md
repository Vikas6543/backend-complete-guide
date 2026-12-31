# Module 6: Backend Architecture and Design Patterns

> **Status: written.** All code in `code/` is type-checked, tested and has been run on Node.js 24. The repository and outbox tests use a real MongoDB. The payment provider is a stand-in.

- **Phase:** 3 (Architecture and integrations)
- **Estimated time:** 25 hours
- **Prerequisites:** Modules 3 to 5

Until now the question was "how do I build this?". Now it becomes "where does it belong, and what will it cost us in a year?". That question separates senior engineers from others, and interviews test it.

The example is a small shop, built as a modular monolith. The patterns are not shown as isolated drawings: each one does a job in the same program. A test fails if someone breaks the architecture.

## Outcomes

1. Choose an architecture for a stated situation, and name what gets worse because of it.
2. Build modules with borders that a test enforces.
3. Keep business rules free of HTTP and database code.
4. Use dependency injection without a framework.
5. Recognise when a pattern helps and when it is decoration.
6. Publish events reliably, and handle repeats.
7. Build and receive signed webhooks.

## Lessons

| # | Lesson | Code |
| --- | --- | --- |
| 1 | [MVC](theory.md#lesson-1-mvc) | – |
| 2 | [Layered architecture](theory.md#lesson-2-layered-architecture) | Modules 3 to 5 |
| 3 | [Clean architecture](theory.md#lesson-3-clean-architecture) | [orders/](code/src/shop/orders/), [boundaries.ts](code/src/boundaries.ts) |
| 4 | [Modular monolith](theory.md#lesson-4-modular-monolith) | [compose.ts](code/src/shop/compose.ts) |
| 5 | [Microservices](theory.md#lesson-5-microservices) | – |
| 6 | [Service-to-service communication](theory.md#lesson-6-service-to-service-communication) | [gateway.ts](code/src/gateway/gateway.ts) |
| 7 | [API gateway](theory.md#lesson-7-api-gateway) | [gateway.ts](code/src/gateway/gateway.ts) |
| 8 | [Event-driven architecture](theory.md#lesson-8-event-driven-architecture) | [outbox.ts](code/src/messaging/outbox.ts) |
| 9 | [Message queues](theory.md#lesson-9-message-queues) | [job-queue.ts](code/src/messaging/job-queue.ts) |
| 10 | [Background jobs](theory.md#lesson-10-background-jobs) | [job-queue.ts](code/src/messaging/job-queue.ts) |
| 11 | [Webhooks](theory.md#lesson-11-webhooks) | [webhooks.ts](code/src/messaging/webhooks.ts) |
| 12 | [Choosing an architecture](theory.md#lesson-12-choosing-an-architecture) | – |
| 13 | [SOLID principles](theory-patterns.md#lesson-13-solid-principles) | [01-solid.ts](code/src/patterns/01-solid.ts) |
| 14 | [Dependency injection](theory-patterns.md#lesson-14-dependency-injection) | [compose.ts](code/src/shop/compose.ts) |
| 15 | [Service pattern](theory-patterns.md#lesson-15-service-pattern) | [order.service.ts](code/src/shop/orders/application/order.service.ts) |
| 16 | [Repository pattern](theory-patterns.md#lesson-16-repository-pattern) | [mongo-order.repository.ts](code/src/shop/orders/infrastructure/mongo-order.repository.ts) |
| 17 | [Factory pattern](theory-patterns.md#lesson-17-factory-pattern) | [02-singleton-factory.ts](code/src/patterns/02-singleton-factory.ts) |
| 18 | [Singleton pattern](theory-patterns.md#lesson-18-singleton-pattern) | [02-singleton-factory.ts](code/src/patterns/02-singleton-factory.ts) |
| 19 | [Strategy pattern](theory-patterns.md#lesson-19-strategy-pattern) | [methods.ts](code/src/shop/payments/methods.ts) |
| 20 | [Adapter pattern](theory-patterns.md#lesson-20-adapter-pattern) | [methods.ts](code/src/shop/payments/methods.ts) |
| 21 | [Observer pattern](theory-patterns.md#lesson-21-observer-pattern) | [events.ts](code/src/shop/shared/events.ts) |

Then: [practical examples](practical-examples.md) → [exercises](exercises.md) → [best practices](best-practices.md) → [production guide](production-guide.md) → [interview questions](interview-questions.md)

## Setup

```bash
cd code
npm install
npm test
npm run ex src/shop/demo.ts
```

The first test run downloads a MongoDB binary if Modules 4 and 5 have not already done so. No other server is needed.

If npm reports the wrong Node.js version, see [Troubleshooting](../01-javascript-typescript/README.md#troubleshooting), or run directly:

```bash
node --import tsx src/shop/demo.ts
node --import tsx --test test/shop.test.ts
```

## Further reading

- [Microservices patterns: saga](https://microservices.io/patterns/data/saga.html) and [transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
- Martin Fowler: [MonolithFirst](https://martinfowler.com/bliki/MonolithFirst.html), [Strangler Fig](https://martinfowler.com/bliki/StranglerFigApplication.html)
- [Refactoring Guru: design patterns](https://refactoring.guru/design-patterns), with diagrams
- [Architecture decision records](https://adr.github.io/)

## Before Module 7

You need Exercises 1 to 4, and you should be able to explain the dual-write problem without notes. Module 7 uses Redis: caching, rate limits shared between servers, and BullMQ, which replaces the teaching queue from this module.

[Previous: Module 5](../05-authentication-authorization/README.md) · [Next: Module 7](../07-redis-caching/README.md) · [Roadmap](../ROADMAP.md)
