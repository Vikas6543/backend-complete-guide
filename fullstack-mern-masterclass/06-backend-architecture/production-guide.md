# Module 6: production guide

## From this module to production

| Here                           | In production                            | Module |
| ------------------------------ | ---------------------------------------- | ------ |
| `EventBus` in memory           | Outbox plus queue for events that matter | 7      |
| `JobQueue` in memory           | BullMQ or SQS                            | 7, 14  |
| Payments remembered in a `Set` | Collection with a unique index           | 4, 9   |
| Webhook IDs in a `Set`         | Collection with a unique index           | 9      |
| Relay called by a test         | Its own process, running in a loop       | 7      |
| Our own gateway                | Load balancer or managed gateway         | 14     |

## Processes

One codebase, several start files:

```mermaid
flowchart LR
  LB[Load balancer] --> W1[web] & W2[web]
  W1 & W2 --> DB[(MongoDB)]
  R[relay] --> DB
  R --> Q[[Queue]]
  Q --> J1[worker] & J2[worker]
```

Web and workers are scaled separately, and a heavy job cannot block a request. This solves many problems for which people introduce microservices.

## What to watch

| Signal                                    | Means                                                 |
| ----------------------------------------- | ----------------------------------------------------- |
| Age of the oldest unsent outbox message   | The relay is down, or the broker is                   |
| Age of the oldest waiting job             | Too few workers, or a slow dependency                 |
| Dead-letter count above zero              | Someone must look today                               |
| Orders `pending` for more than 15 minutes | An event was lost, or a payment is unclear            |
| Share of `degraded: true` answers         | An optional service has a problem that no error shows |

The fourth line is the most valuable. It measures the *business result*, so it finds failures that you did not think of.

## Cleaning up

The outbox grows forever. Delete sent messages after some days, for example with a TTL index on `sentAt`. MongoDB ignores documents in which that field is not a date, so unsent messages (`null`) stay.

## Changing events safely

Producers and consumers are never deployed in the same second, and old messages are still waiting in the queue.

1. Adding an optional field is safe.
2. To rename: write both fields → update all readers → wait until old messages are gone → remove the old field.
3. If the meaning changes, create a new event: `order.placed.v2`.

## Incident example: "Paid, but the order is still pending"

**Report.** Support has 23 customers whose card was charged, while their orders are still pending.

**Evidence.** All 23 payments happened within 40 seconds, during a deployment. The provider's dashboard shows "captured". Our logs show no `payment.succeeded` for them.

**Cause.** The old process charged the card, and was stopped before it published the event. The event existed only in memory. On `SIGTERM` the server closed its HTTP connections, but did not wait for running event handlers.

**Contain.** Compare all pending orders with the provider, and confirm those that are paid. Use the normal `confirm` method, not a manual database update, so that emails are sent as well.

**Prevent**

1. Save the payment result and its event in one transaction (outbox).
2. Receive the provider's webhook, which does not depend on our process being alive.
3. A job every ten minutes compares pending orders with the provider.
4. An alert for orders that stay pending too long.

**Lesson.** Each part had been tested and worked. The error was in the gap *between* two lines. Ask of every pair of steps: "and if we stop exactly here?"

## Readiness checklist

- [ ] The boundary check runs in CI
- [ ] No important event exists only in memory
- [ ] Every consumer has a test that sends the same message twice
- [ ] Jobs have an attempt limit, a dead-letter queue and an alert
- [ ] Every outgoing call has a timeout, shorter than that of its caller
- [ ] Webhooks: signature on the raw body, unique ID, fast answer
- [ ] A job compares our state with that of the payment provider
- [ ] Shutdown waits for running work
- [ ] Important decisions are written down as ADRs

[Next: interview questions](interview-questions.md)
