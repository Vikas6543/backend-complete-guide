# Module 3: interview questions

Answer aloud first. As a former API *consumer*, you have an advantage: say what bad APIs cost you on the frontend.

## Beginner

<details><summary>1. What is middleware?</summary>

A function with access to the request, the response and <code>next</code>. It can answer, modify, or pass on. Express runs middleware in the order registered.
</details>

<details><summary>2. 401 or 403?</summary>

401: the server does not know who you are, so log in. 403: it knows, and you may not do this. For secret resources, 404 can hide their existence.
</details>

<details><summary>3. PUT or PATCH?</summary>

PUT replaces the whole resource and is idempotent. PATCH changes part of it and is not necessarily idempotent, for example "add 1 to stock".
</details>

<details><summary>4. How does Express recognise an error handler?</summary>

By its four parameters. It must also be registered after the routes it serves.
</details>

<details><summary>5. Why validate on the server when the form already does?</summary>

Anyone can call the API directly. Frontend checks are for convenience; server checks are for correctness and security.
</details>

## Intermediate

<details><summary>6. Offset or cursor pagination?</summary>

Offset allows page numbers and totals, but deep pages are slow and changes cause repeats or gaps. Cursors are stable and fast with an index, but only go forwards or backwards. Offsets suit admin tables; cursors suit feeds and exports.
</details>

<details><summary>7. What does Express 5 change about async errors?</summary>

A rejected promise returned by a handler goes to the error handler automatically. Version 4 needed a wrapper or <code>try/catch</code>. Errors in detached callbacks are still not caught.
</details>

<details><summary>8. Explain CORS and preflight.</summary>

Browsers block pages from reading other origins' responses unless allowed by headers. Non-simple requests are preceded by an <code>OPTIONS</code> question. It protects browser users, not the API, and other clients ignore it.
</details>

<details><summary>9. How do you structure a growing Express project?</summary>

By feature, each with routes, service, repository and schemas. Dependencies point inwards to interfaces. Features talk through services, never through each other's storage. Shared HTTP concerns sit in middleware.
</details>

<details><summary>10. What is mass assignment?</summary>

Saving client input without selecting fields, so a client can set <code>role</code> or <code>price</code>. Prevent it with strict schemas and by building the stored object on the server.
</details>

<details><summary>11. Does an ETag reduce server load?</summary>

It reduces bandwidth. With Express's default the handler still runs and the body is still built. To save work, keep a cheap version value or put a cache in front.
</details>

## Advanced

<details><summary>12. How do you evolve an API used by mobile apps you cannot force to update?</summary>

Prefer additive changes. Run old and new forms together, version only the outer mapping over one core, measure use per client version, announce dates with <code>Sunset</code>, and provide a minimum-version check in the app for emergencies.
</details>

<details><summary>13. Why is <code>trust proxy: true</code> dangerous?</summary>

Express then believes the leftmost <code>X-Forwarded-For</code> entry, which clients can write. That defeats IP rate limits and falsifies audit logs. Configure the exact number or addresses of trusted proxies.
</details>

<details><summary>14. Two requests create the same SKU simultaneously. How do you guarantee one wins?</summary>

A unique index in the database, treating the duplicate error as 409. A check before inserting is a race, and a lock in one process does not cover other instances.
</details>

<details><summary>15. How do you make <code>POST /orders</code> safe to retry?</summary>

The client sends an <code>Idempotency-Key</code>. The server atomically claims it, performs the work, and stores the response. Repeats get the stored result. Handle the same key with a different body (an error), requests still in progress, and expiry.
</details>

<details><summary>16. REST, GraphQL or tRPC?</summary>

REST: broad compatibility and HTTP caching; default for public APIs. GraphQL: many clients with different data needs, at the price of caching and query-cost control. tRPC: fast development when one team owns both TypeScript ends. Base the choice on who the clients are.
</details>

## Scenario-based

<details><summary>17. A partner says your API is unreliable. Your dashboard is green. What now?</summary>

Ask for request IDs and times. Look at that client's traffic, not the average. Check 4xx and 429, p99, requests aborted by the client, and errors at the load balancer, which your app never sees. "200 with an error body" also hides failures.
</details>

<details><summary>18. The product list takes 8 seconds for one customer.</summary>

Reproduce with their parameters. Suspect a deep offset, a missing index for that filter and sort, a very large page, or a query per item. Compare time in the database with time in serialization. Then fix it, and restrict the parameters that made it possible.
</details>

<details><summary>19. Design an endpoint to export a million orders.</summary>

Do not do it in one request. <code>POST /exports</code> returns 202 with a status URL. A worker streams with a cursor to object storage and then provides a signed, expiring link. Limit exports per user, and check permissions both when creating and when downloading.
</details>

## Debugging

<details><summary>20. "Cannot set headers after they are sent to the client". Why?</summary>

```ts
if (!product) res.status(404).json({ error: 'missing' });
res.json(product);
```

Two responses, because <code>return</code> is missing. Throwing an error prevents this kind of bug.
</details>

<details><summary>21. Requests to one route hang until they time out.</summary>

Some path neither responds nor calls <code>next()</code>: middleware with an early <code>return</code>, an unawaited callback, or, in Express 4, a rejected promise. Add logs at each step, and a request timeout.
</details>

<details><summary>22. Renaming a product sets its stock to 0. Why?</summary>

The PATCH schema reused the create schema, whose <code>stock</code> has a default of 0, so the default filled the missing field. Define updates without defaults, and test that untouched fields stay unchanged.
</details>

<details><summary>23. <code>req.body</code> is <code>undefined</code>.</summary>

The JSON parser is missing, is registered after the route, or the client did not send <code>Content-Type: application/json</code>.
</details>

## Coding

| Task | Time | Reference |
| --- | --- | --- |
| Typed validation wrapper | 30 min | [route.ts](code/src/http/route.ts) |
| Error-handling middleware | 20 min | [error-handler.ts](code/src/middleware/error-handler.ts) |
| Cursor pagination | 30 min | [product.service.ts](code/src/products/product.service.ts) |
| Token-bucket rate limiter | 30 min | Write it yourself, with an injected clock |

## Architecture

<details><summary>24. Design the API for a food-ordering app.</summary>

Clarify the clients, scale and consistency needs first. Resources: restaurants, menus, carts, orders, payments. Public, cacheable reads for menus. Order creation is idempotent and priced on the server, with a state machine for status. Push status by WebSocket or server-sent events with polling as a fallback. Cursor paging for history. State the trade-offs aloud.
</details>

<details><summary>25. When does one Express application need splitting?</summary>

When parts must scale, deploy or fail independently, or several teams block each other, and not because of line count. First enforce feature boundaries inside one application. That gives most of the benefit without network calls, distributed transactions and extra operations. Module 6 covers this.
</details>

[Back to the module](README.md) · [Track your progress](../PROGRESS.md)
