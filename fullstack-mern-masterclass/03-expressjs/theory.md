# Module 3 theory, part 1: building the API

Lessons 1 to 8. [Part 2](theory-operations.md) covers responses, lists, uploads and operations.

This module uses **Express 5**. Many tutorials still show Express 4. The differences that matter:

| Topic | Express 4 | Express 5 |
| --- | --- | --- |
| A rejected promise in a handler | Request hangs unless you catch it | Sent to the error handler |
| `req.query` | Writable | Read-only getter |
| `req.body` with no parser | `{}` in many setups | `undefined` |
| Wildcard route | `/files/*` | `/files/*splat` (must be named) |
| Optional segment | `/:id?` | `{/:id}` |

---

## Lesson 1: Express architecture

**In simple terms.** Express is a list of functions. A request walks down the list until one of them answers.

**Why use it?** With plain `node:http` you write routing, body parsing and error handling yourself, as in Module 1. Express supplies the list and the walking, and little else. You choose the rest.

**How it works internally.** `express()` returns a function `(req, res)` that you can give to `http.createServer`. Inside is a router with an ordered stack of *layers*. Each layer has a path and a handler. For every request the router tests layers in order. `next()` means "keep looking". `next(error)` means "skip to the next error handler".

```mermaid
flowchart LR
  S["Node http server"] --> A["app(req, res)"] --> L1["Layer: logger"] --> L2["Layer: helmet"] --> L3["Layer: /v1/products router"] --> R["Matching route"]
  L3 -.->|"nothing matched"| N["notFound"]
  R -.->|"throws"| E["errorHandler"]
```

**App and server are separate.** [app.ts](code/src/app.ts) builds the app from its dependencies and opens no port. [server.ts](code/src/server.ts) reads the config, listens and handles signals. Tests can therefore create a fresh app each time.

**Alternatives**

| | Choose when |
| --- | --- |
| Express | Largest ecosystem; most teams and interviews |
| Fastify | You want built-in schemas and lower overhead |
| NestJS | A large team wants an imposed structure |
| Hono | Edge runtimes |

For most APIs the database dominates, so framework speed is rarely the deciding factor.

**Common mistake.** Calling `app.listen` in the file that defines the app, which makes every test open a port.

**Try it.** Print `app.router.stack.map((layer) => layer.name)` and match each entry to a line in `app.ts`.

**Interview check.** What exactly does `express()` return?

---

## Lesson 2: Scalable project structure

**In simple terms.** Keep things that change together in one folder.

```text
src/
  server.ts            starts the process
  app.ts               assembles the app
  config.ts  logger.ts
  http/                errors, validated route helper
  middleware/          logging, errors, security
  docs/                OpenAPI
  products/            everything about products
    product.schema.ts      shapes and validation
    product.repository.ts  storage interface and implementation
    product.service.ts     business rules
    product.routes.ts      HTTP
    image-store.ts
```

**By layer or by feature?** Folders named `controllers/`, `services/` and `models/` look tidy with three features. With thirty, one change touches five distant folders. Feature folders keep a change local, and a feature could later become its own service.

**Direction of dependencies**

```mermaid
flowchart LR
  R["Routes<br/>HTTP"] --> S["Service<br/>rules"] --> I["Repository interface"]
  M["In-memory implementation"] -.->|"implements"| I
  G["MongoDB implementation<br/>Module 4"] -.->|"implements"| I
```

The service depends on an *interface*. Swapping the database does not change it.

**Rules between features.** `orders` may call the products *service*, never its repository. Otherwise nobody can change how products are stored.

**Do not over-build.** Four files are reasonable for a feature with real rules. For a health check, one line in `app.ts` is enough.

**Common mistake.** A `utils/` folder that collects everything without a home.

**Try it.** Sketch the folder for `orders`. What does it need from `products`?

**Interview check.** How would you organise an API with 30 resources and four teams?

---

## Lesson 3: Routing

**In simple terms.** A route is a method, a path pattern and a handler.

```ts
router.get('/:id', handler);             // GET /v1/products/42
app.use('/v1/products', router);         // mount point
```

`app.use(path)` matches a path *prefix* and any method. `app.get(path)` matches the whole path and one method.

**Order matters.** `/products/:id` also matches `/products/search`. Register the specific route first. Validating `:id` as a UUID, as this module does, also turns such mistakes into a clear 400.

**Parameters are strings from strangers.** `req.params.id` is decoded text. Validate before use.

**Router-level middleware** applies to a group. This is a good way to protect everything under one path, so nobody can forget it on a new route:

```ts
const admin = Router();
admin.use(requireAdmin);       // every route below is protected
admin.get('/reports', reports);
```

In [product.routes.ts](code/src/products/product.routes.ts) reads are public and writes are not, so `requireAdmin` is listed on each write route instead.

**Common mistakes**

- Two routers that both match, where the first never calls `next()`.
- Building a path pattern from user input. Patterns can become slow regular expressions.

**Try it.** Add `GET /v1/products/by-sku/:sku`. Does its position in the file matter? Why?

**Interview check.** How do `app.use('/a', f)` and `app.get('/a', f)` differ for the URL `/a/b`?

---

## Lesson 4: Controllers and services

**In simple terms.** The controller speaks HTTP. The service knows the business. Neither does the other's job.

| Layer | Knows about | Must not know about |
| --- | --- | --- |
| Route or controller | URL, status, headers | SQL, MongoDB, rules |
| Service | Rules, order of steps | `req`, `res` |
| Repository | Storage | HTTP, rules |

**Why it pays off.** The same service can be called by a queue worker, a script or a test. If the rule "SKUs are unique" lives in a route handler, the CSV importer will not follow it.

Controllers here are the small functions in the routes file:

```ts
router.post('/', requireAdmin, route({ body: CreateProductSchema }, async ({ body }, req, res) => {
  const product = await service.create(body);
  res.status(201).location(`${req.baseUrl}/${product.id}`).json({ data: product });
}));
```

A separate `product.controller.ts` is fine when handlers grow. Two-line handlers do not need their own file.

**A detail in `create`.** The service does not check whether the SKU exists before inserting:

```mermaid
sequenceDiagram
  participant A as Request A
  participant B as Request B
  participant D as Storage
  A->>D: does KB-100 exist? no
  B->>D: does KB-100 exist? no
  A->>D: insert
  B->>D: insert
  Note over D: Duplicate
```

It inserts and lets storage refuse. In Module 4 a unique index does this job. Only the database sees all instances of your app.

**Errors.** The service throws `AppError('CONFLICT', ...)`. The code happens to map to a status, but the service never mentions 409. The mapping is in one table.

**Common mistakes**

- Passing `req` into a service.
- A service that only forwards to a repository, repeated for 40 entities. If a feature truly has no rules, skip the layer.

**Try it.** Write a script that creates ten products using `ProductService` without HTTP. If that is hard, the layers are leaking.

**Interview check.** Where do you put "a customer may hold at most five open orders"?

---

## Lesson 5: Middleware and the request lifecycle

**In simple terms.** Middleware is a function that sees a request on its way in and can answer it, change it, or pass it on.

**The lifecycle in this app**

```mermaid
flowchart TD
  A["Request"] --> B["Request ID and logger"]
  B --> H["Health checks answer here"]
  B --> C["Helmet, CORS, compression"]
  C --> D["Rate limit"]
  D --> E["JSON body parser"]
  E --> F["API key, on write routes"]
  F --> G["Validation"] --> K["Handler"] --> L["Response sent"] --> M["Log line written"]
  D -.->|"429"| X["Error handler"]
  E -.->|"400, 413"| X
  F -.->|"401"| X
  G -.->|"400"| X
  K -.->|"any error"| X
  X --> L
```

**Every position has a reason**

- *Logger first*, so rejected requests are recorded too.
- *Health checks before the rate limiter*, or your own platform can be throttled and restart the app.
- *Rate limit before body parsing*, because rejecting should be cheap.
- *API key before file upload*, so strangers cannot fill your memory.
- *Error handler last*, because it only catches what comes before it.

**Watch it run.** [01-middleware-order.ts](code/src/examples/01-middleware-order.ts) prints:

```text
1 outer: before
2 only for /admin
3 handler starts
4 outer: after next() returned; the handler may still be waiting
5 response finished
```

Line 4 comes before the response. `next()` does not wait for async handlers. To act when a response ends, listen for `finish` (sent successfully) or `close` (ended for any reason, including a disconnect).

**Writing your own.** A configurable middleware is a function that returns one:

```ts
export const requireApiKey = (expected: string): RequestHandler => {
  const expectedDigest = digest(expected);        // once, at startup
  return (req, _res, next) => {                   // on each request
    const given = req.get('x-api-key');
    if (!given || !timingSafeEqual(digest(given), expectedDigest)) {
      throw new AppError('UNAUTHENTICATED', 'A valid API key is required');
    }
    next();
  };
};
```

**Common mistakes**

- Neither answering nor calling `next()`: the request hangs.
- Calling `next()` *and* sending a response: "Cannot set headers after they are sent". Write `return next(...)`.
- Heavy work in global middleware, paid for by every request.
- Business logic in middleware, where it is hard to find.

**Try it.** Write `serverTiming()`, which adds a `Server-Timing` header with the duration. When must the header be set?

**Interview check.** Why does code after `next()` not reliably run after the response?

---

## Lesson 6: Centralized error handling

**In simple terms.** Handlers throw. One function at the end decides what the client sees.

**How Express recognises it.** Error middleware has exactly **four parameters**. Remove an unused `next`, and Express treats it as ordinary middleware that never sees an error.

**Kinds of error reaching it**

| Source | Example | Response |
| --- | --- | --- |
| Your `AppError` | Unknown product | Its own code and message |
| Body parser | Broken JSON, oversized body | 400, 413 |
| Upload library | File too large | 413 |
| Router | Malformed `%` in the URL | 400 |
| Anything else | Database failure, bug | 500, generic text, full log |

[error-handler.ts](code/src/middleware/error-handler.ts) translates each kind. The client always gets:

```json
{
  "error": {
    "code": "VALIDATION",
    "message": "Request is invalid",
    "details": [{ "in": "body", "path": "pricePaise", "message": "..." }],
    "requestId": "ebfcc68b-40f4-4cf1-9b50-4126a841885c"
  }
}
```

The `requestId` is worth a lot: a customer sends a screenshot, and you find the exact log lines.

**After headers are sent** you cannot change the status. Pass the error to `next(error)` so Express closes the connection, and the client knows that the response is incomplete.

**What Express cannot catch.** Errors thrown in a detached callback or timer are outside its promise chain:

```ts
app.get('/x', (_req, res) => {
  setTimeout(() => { throw new Error('crashes the process'); }, 10);
});
```

**A standard format exists.** [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) defines `application/problem+json`. For a public API it is a good choice. Internally, any single consistent shape works.

**Common mistakes**

- `try/catch` with `res.status(500)` in every handler.
- Sending `error.message` or a stack trace for unknown errors.
- Registering routes after the error handler.

**Try it.** Remove the fourth parameter and run the tests. Which fail, and how?

**Interview check.** How are async errors handled differently in Express 4 and 5?

---

## Lesson 7: REST design, methods and status codes

**In simple terms.** URLs name *things*. Methods say what to do to them. Status codes say what happened.

| Method | Meaning | Safe | Idempotent |
| --- | --- | --- | --- |
| GET | Read | Yes | Yes |
| POST | Create, or run an action | No | No |
| PUT | Replace completely | No | Yes |
| PATCH | Change some fields | No | Not guaranteed |
| DELETE | Remove | No | Yes |

*Safe* means it changes nothing the client asked for. *Idempotent* means repeating it leaves the same final state. This is practical: browsers, proxies and retry code repeat idempotent requests on their own. A GET that deletes something will be triggered by a link preview one day.

**Status codes worth using precisely**

| Code | Use |
| --- | --- |
| 200, 201, 202, 204 | OK; created, with `Location`; accepted for later; no body |
| 304 | Cached copy is still valid |
| 400 | Malformed or invalid input |
| 401 | Not authenticated: I do not know who you are |
| 403 | Authenticated, but not allowed |
| 404 | Does not exist, or you may not know that it does |
| 409 | Conflicts with current state |
| 413, 415, 429 | Too large, wrong type, too many |
| 500, 502, 503, 504 | Our fault: bug, bad upstream, unavailable, upstream timeout |

Some APIs use 422 for well-formed but invalid input. Either is acceptable. Pick one.

**URL design**

- Plural nouns: `/v1/orders/123/items`.
- Nest one level at most. `/v1/items/9` beats `/v1/users/1/orders/2/items/9`.
- Actions that are not simple updates can be a sub-resource: `POST /v1/orders/123/cancellation`. A clear `POST /v1/orders/123/cancel` is also fine.

**Making POST safe to retry.** The client sends an `Idempotency-Key`, and the server stores the first result against it. Module 9 implements this for payments.

**Common mistakes**

- `200 OK` with `{ "success": false }`. Monitoring, caches and `fetch` wrappers all believe the status.
- 401 and 403 swapped.
- 500 for bad input, which wakes someone up for a typing error.

**Try it.** Design the URLs, methods and codes for: apply a coupon, reorder a past order, export orders.

**Interview check.** Is DELETE idempotent if the second call returns 404? *(Yes. Idempotency concerns the resulting state, not the response.)*

---

## Lesson 8: Request validation

**In simple terms.** Everything from outside is wrong until checked: body, query, parameters, headers.

[route.ts](code/src/http/route.ts) checks all parts and gives the handler typed values:

```ts
router.patch('/:id', requireAdmin, route(
  { params: IdParams, body: UpdateProductSchema },
  async ({ params, body }, _req, res) => { /* params.id: string, body: UpdateProduct */ },
));
```

```mermaid
flowchart LR
  Q["req.params, req.query, req.body"] --> Z["Schemas"]
  Z -->|"all valid"| H["Handler with typed input"]
  Z -->|"any problem"| E["400 listing every problem"]
```

**Choices in [product.schema.ts](code/src/products/product.schema.ts)**

1. **`strictObject`** rejects unknown fields. This prevents *mass assignment*, where a client adds `"role": "admin"`, and it catches spelling mistakes.
2. **Query values are strings**, so numbers use `z.coerce`. JSON body numbers do not, so `"5"` is refused.
3. **Everything has a maximum.** Text length, page size, stock.
4. **Money is an integer** in the smallest unit. `0.1 + 0.2` is not `0.3` in floating point.
5. **The update schema is not simply `CreateProductSchema.partial()`.** `stock` has a default of 0 when creating. If that default applied to PATCH, renaming a product would reset its stock. A test guards against this.

**Validation is not business logic.** "Quantity is a positive integer" is validation. "Enough stock is available" is a rule for the service, because it depends on current data.

**Frontend validation** helps users. It protects nothing, since anyone can call the API with curl.

**Common mistakes**

- Validating the body but trusting `req.query`.
- Validating, and then using `req.body` instead of the parsed result, which loses trimming and defaults.
- Stopping at the first error, so users fix a form one field at a time.

**Try it.** Refuse requests where `minPrice` is greater than `maxPrice`. Where will the error's `path` point?

**Interview check.** What is mass assignment, and how does a strict schema prevent it?

---

## Official documentation

- [Express 5 API](https://expressjs.com/en/5x/api.html) · [Migrating to Express 5](https://expressjs.com/en/guide/migrating-5.html) · [Error handling](https://expressjs.com/en/guide/error-handling.html)
- [HTTP semantics, RFC 9110](https://www.rfc-editor.org/rfc/rfc9110) · [MDN: status codes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status)
- [Zod](https://zod.dev/)

[Continue to part 2](theory-operations.md)
