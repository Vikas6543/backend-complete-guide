# Module 6: interview questions

At four to six years of experience, architecture questions rarely have one right answer. Interviewers listen for three things: the *situation* in which your choice is right, what it *costs*, and what you would *watch*.

## Beginner

<details><summary>1. What is MVC, and what does it look like in an Express API?</summary>

Model: data and rules. View: the output, in an API the JSON. Controller: receives the request and connects them. It does not say where business logic goes, so controllers tend to grow. A service layer fixes that.
</details>

<details><summary>2. Why separate controller, service and repository?</summary>

Each changes for a different reason: HTTP, business rules, storage. A service can then be used by routes, jobs and tests. Each part can be tested separately.
</details>

<details><summary>3. What is dependency injection?</summary>

An object receives its dependencies from outside instead of creating or importing them. It makes them visible and replaceable. A framework is not required: constructor or function arguments are enough.
</details>

<details><summary>4. What is a message queue for?</summary>

It stores work between a producer and a consumer. Requests answer quickly, peaks are smoothed, failures are retried, and the consumer may be down for a while.
</details>

<details><summary>5. Webhook or polling?</summary>

Polling asks repeatedly; it is simple but slow or wasteful. With a webhook the other side calls you when something happens. It needs a public endpoint, signature checks and duplicate handling. Payment systems use webhooks, plus occasional polling as a safety net.
</details>

## Intermediate

<details><summary>6. Explain SOLID with one backend example each.</summary>

S: a service does not send emails itself. O: a new payment method is a new object. L: the in-memory repository refuses duplicate IDs just like the real one. I: orders asks for a one-method price list, not the whole catalog. D: the service defines <code>OrderRepository</code>, and the MongoDB class implements it.
</details>

<details><summary>7. Is a repository useful on top of Mongoose?</summary>

Against: Mongoose is already an abstraction, and a generic wrapper adds nothing. For: with real rules, it keeps queries and documents out of the business code, names the operations, translates errors and allows fast tests. I use it for modules with complicated rules, and not for simple data.
</details>

<details><summary>8. What is wrong with singletons?</summary>

One instance is often fine. Global access is the problem: hidden dependencies, and state shared between tests. Also, it is one per process, so it must not hold state that several servers need to share.
</details>

<details><summary>9. Strategy, factory, adapter: what is the difference?</summary>

Strategy: interchangeable behaviour behind one interface. Factory: decides which object to create. Adapter: changes a foreign interface into ours. A payment module may use all three: a factory picks the strategy, and the strategy is an adapter around a provider's library.
</details>

<details><summary>10. Command or event?</summary>

A command asks one receiver to do something, and can be refused. An event states a fact in the past tense, to any number of receivers. If the sender needs the result, it should be a direct call or a command.
</details>

<details><summary>11. What belongs in an API gateway?</summary>

Shared technical work: TLS, routing, token checks, rate limits, request IDs, timeouts, combining answers. No business rules. Services still check ownership themselves.
</details>

## Advanced

<details><summary>12. Explain the dual-write problem and the outbox pattern.</summary>

Writing to a database and to a broker cannot be atomic. A crash between the two loses the event, or announces something that never happened. The outbox stores the event in the same database transaction. A relay publishes it afterwards. The relay may crash before marking it as sent, so delivery is at least once and consumers must be idempotent. Reading the database's change stream is an alternative to polling.
</details>

<details><summary>13. Is "exactly once" possible?</summary>

Not as a delivery guarantee over a network, because the sender cannot distinguish a lost message from a lost confirmation. The <em>effect</em> can be exactly once: at-least-once delivery, and a consumer that stores the message ID in the same transaction as its change. For external effects such as a card charge, pass an idempotency key to the provider.
</details>

<details><summary>14. How do you keep data consistent across services?</summary>

Avoid the need first: data that must change together belongs in one service. Otherwise a saga: local transactions with compensating actions. Choreography for short flows, orchestration for longer ones. The interface must show intermediate states, and a reconciliation job finds what got stuck.
</details>

<details><summary>15. Layered or clean architecture?</summary>

In layered architecture, business code depends on the data layer below it. In clean architecture, the business code defines interfaces and the data layer depends on them. That protects the rules and makes tests easy, but adds files and mapping. It is worth it for complicated rules, not for simple CRUD.
</details>

<details><summary>16. What is a distributed monolith?</summary>

Services that must be deployed together, share a database, or call each other in long chains. It has the costs of a network without independent teams. Typical causes: cutting by technical layer, or cutting before the business borders were known.
</details>

## Scenario

<details><summary>17. A team of six starts a new product, and the CTO wants microservices. What do you say?</summary>

I ask which problem they should solve. Independent teams do not exist yet, and the borders are still guesses. I propose a modular monolith with enforced borders, separate data per module, and events between modules. It can be split later if needed. I also name the signals for that: teams blocking each other, or one part with very different load. If there is a hard reason, such as a required separate runtime, I would extract only that part.
</details>

<details><summary>18. Checkout takes six seconds. It charges the card, creates a PDF, sends an email and updates the CRM.</summary>

Only the reservation and the payment decision are needed now. PDF, email and CRM become jobs, created through an outbox so that none is lost. Measure first, though: if the payment provider takes five of the six seconds, the queue alone does not solve it. Then I would answer with "payment pending" and update the page when the result arrives.
</details>

<details><summary>19. How would you extract payments from a monolith?</summary>

Clean the border inside first: one interface, no shared collections. Move its data. Put the interface in front of an implementation that can call either the old or the new code. Run the new service in comparison mode without real charges, then move a small percentage of traffic, watch, and increase. Keep the way back open until the old code is deleted.
</details>

## Debugging

<details><summary>20. Some customers receive the same email twice.</summary>

Delivery is at least once, so repeats are expected. The question is why they are frequent. Check whether the job takes longer than its lock, so a second worker starts it, or whether the worker confirms too late or crashes afterwards. Also check two schedulers on two instances. Fix the cause, and also store "sent" per order and message type before calling the provider, with its idempotency key if there is one.
</details>

<details><summary>21. Webhook signatures fail in production, but only for some events.</summary>

Probably the body is parsed and re-created before the check. It works until a body contains special characters, unusual spaces or numbers such as <code>10.0</code>. Verify the raw bytes. Other candidates: the secret of the wrong environment, a proxy that changes the body, or a clock that is wrong, if there is a timestamp.
</details>

<details><summary>22. One slow service makes the whole system slow.</summary>

Requests wait, so connections, memory and queues fill up in every caller: a cascading failure. Look for missing timeouts and stacked retries. Add short timeouts, a limit on parallel calls, a circuit breaker, and an answer without that service where it is optional.
</details>

## Coding

| Task | Look for |
| --- | --- |
| Typed event bus | Wrong event names do not compile; one failing listener does not stop others ([events.ts](code/src/shop/shared/events.ts)) |
| Job queue with retries and a concurrency limit | Growing delay, attempt limit, dead letters ([job-queue.ts](code/src/messaging/job-queue.ts)) |
| Verify a webhook | Raw body, constant-time comparison, age limit ([webhooks.ts](code/src/messaging/webhooks.ts)) |
| Refactor an `if/else` on payment types | Strategy with a `Map`, unknown type handled |
| Order state machine | Allowed changes as data, illegal ones refused ([order.ts](code/src/shop/orders/domain/order.ts)) |

## Architecture

<details><summary>23. Design a notification system for email, SMS and push.</summary>

Producers publish business events and do not know about channels. The notification module maps events to messages, checks user preferences and quiet hours, and adds one job per channel. Each channel is a strategy that wraps a provider's adapter, with its own queue, rate limit and retries. A unique key of event, user and channel prevents repeats. Security messages have their own queue, so a marketing campaign cannot delay a login code. Watch the age of the oldest job per channel and the failure rate per provider.
</details>

<details><summary>24. How do you keep an architecture clean over years?</summary>

Make the right way the easy way: a clear module template, one public file, automatic border checks in CI, and decision records with reasons. Review <code>shared/</code> regularly. Measure how many modules an average change touches; if the number rises, the borders no longer fit the business and should be moved.
</details>

<details><summary>25. How would you send webhooks to 5,000 customers?</summary>

An outbox event creates one delivery job per subscriber. Each request is signed with that customer's secret, and has an ID and timestamp. Short timeout, retries with growing delay for about a day, then switch the endpoint off and inform the customer. Limit parallel requests per customer, so one slow server does not use all workers. Offer a delivery log with a "send again" button. Block internal addresses and re-check them after DNS resolution, because the URL comes from a user.
</details>

[Back to the module](README.md) · [Next: Module 7](../07-redis-caching/README.md)
