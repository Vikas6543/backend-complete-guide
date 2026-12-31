# Module 3 theory, part 2: lists, uploads and operating the API

Lessons 9 to 17. [Part 1](theory.md) covers structure, errors and validation.

---

## Lesson 9: Standardized responses

**In simple terms.** Every success looks alike, and every error looks alike, so clients need one piece of code for each.

```json
{ "data": { "id": "..." } }
{ "data": [], "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 } }
{ "error": { "code": "NOT_FOUND", "message": "...", "requestId": "..." } }
```

**Why wrap lists?** A bare array has nowhere to put paging information. Adding it later would break every client.

**Conventions to fix early**

| Topic | This course |
| --- | --- |
| Field names | camelCase |
| Dates | ISO 8601 in UTC |
| Money | Integer in the smallest unit |
| IDs | Strings, even when numeric |
| Unknown or empty | `null`; empty list `[]`, never missing |
| Error codes | Stable upper-case text. Clients test `code`, never `message` |

**Trade-off.** The wrapper adds a little noise. Some excellent APIs return bare objects for single items. Consistency matters more than either style.

**Common mistake.** Repeating the status in the body (`"success": true, "status": 200`). It adds nothing and can disagree with the real one.

**Try it.** Write the frontend `apiFetch` wrapper that uses this shape and throws a typed error.

**Interview check.** Why should clients not depend on the error message text?

---

## Lesson 10: Pagination, sorting and filtering

**In simple terms.** Never return "all". Lists grow, and one day "all" is 400,000 rows.

| | Page and offset (v1) | Cursor (v2) |
| --- | --- | --- |
| Request | `?page=3&limit=20` | `?cursor=eyJ...&limit=20` |
| Jump to page 57 | Yes | No |
| Total count | Usual | Usually left out |
| Deep pages | Slow: the database walks past all skipped rows | Constant, with the right index |
| Data changes meanwhile | Rows repeat or are missed | Stable |
| Fits | Admin tables | Feeds, infinite scroll, exports |

**Why offsets skip and repeat**

```mermaid
sequenceDiagram
  participant C as Client
  participant D as Newest first: E D C B A
  C->>D: page 1, limit 2
  D-->>C: E D
  Note over D: F is added at the front
  C->>D: page 2, limit 2
  D-->>C: D C (D appears again)
```

**How a cursor works.** It says where you stopped: "after this `createdAt` and `id`". It is base64 text so that clients treat it as opaque and you can change its contents. It is *not* secret or tamper-proof, so the server validates it like any other input.

**Ties need a second key.** Ten products may share one `createdAt` or price. Sorting by that alone leaves their order undefined, so rows can move between pages. Always add a unique field, here `id`.

**Is there a next page?** Ask for `limit + 1` rows. If the extra one arrives, there is more. This avoids a count, which can cost more than the query.

**Sorting and filtering safely**

- Allow a fixed list of fields. An open `?sort=` can force a full scan or reveal the order of private data.
- Every permitted combination of filter and sort should have an index behind it (Module 4). This is a reason to offer fewer combinations.

**Common mistakes**

- No maximum for `limit`.
- Cursor paging on a field that changes, such as `updatedAt`, without expecting rows to move.
- Passing `req.query` directly to the database.

**Try it.** Add `?sort=pricePaise` to v2. What must the cursor contain?

**Interview check.** Page 5,000 is slow. Why, and what are two remedies?

---

## Lesson 11: File uploads

**In simple terms.** Files are the most dangerous input: large, and with a name and a type the sender invented.

```mermaid
flowchart LR
  R["multipart request"] --> A["Authenticate"] --> L["Limit size and count"] --> B["Check first bytes"] --> N["Generate a name"] --> S["Store"] --> U["Return a URL"]
```

**What this module does**

| Threat | Defence |
| --- | --- |
| Huge file | 2 MB limit, enforced while reading |
| Stranger filling memory | `requireAdmin` runs before `upload` |
| Path traversal in the name | The client's name is never used |
| HTML or script disguised as an image | Bytes are checked, not `Content-Type`; served with `nosniff` |
| Overwriting files | Random name, and a write that fails if it exists |

SVG is deliberately not accepted, because it can contain scripts.

**Limits of the byte check.** It confirms how a file *starts*. A file can be a valid PNG and still carry something else. Re-encoding images (for example using `sharp`) gives stronger assurance and removes metadata such as GPS position.

**Memory or disk?** `memoryStorage` is simple and suits small files. Memory use is file size times concurrent uploads: 2 MB × 100 is 200 MB. For larger files, stream.

**In production, avoid handling the bytes at all.** The browser uploads directly to object storage with a short-lived signed URL, and your API only issues the URL and records the result. Modules 9 and 14 build this. Serving user files from a separate domain adds more protection.

**Common mistakes**

- Trusting the extension or `file.mimetype`.
- Saving to the container's disk, which is lost on deploy and not shared between instances.

**Try it.** Uploading a second image leaves the first file on disk. Design the cleanup. What if it fails halfway?

**Interview check.** Walk me through securing a profile picture upload.

---

## Lesson 12: API versioning

**In simple terms.** Once others use your API, you cannot change it freely. Old mobile apps live for years.

| Safe | Breaking |
| --- | --- |
| New endpoint | Removing or renaming a field |
| New optional input | A new required input |
| New output field | Changing a type or meaning |
| Looser validation | Stricter validation |

A new value in an output enum *can* break clients with an exhaustive `switch`. Ask them to handle unknown values.

**Where to put the version**

| | Pro | Con |
| --- | --- | --- |
| URL, `/v2/products` | Visible, easy to route and test | One resource has two URLs |
| Header | Clean URLs | Easy to forget, harder to explore |
| Date-based header, as Stripe does | Fine-grained | Needs real infrastructure |

This course uses the URL.

**Version the edge, not the core.** In the code, v1 and v2 share one service. Only the outer mapping differs:

```ts
const toV2 = ({ pricePaise, ...rest }: Product) => ({ ...rest, price: { amount: pricePaise, currency: 'INR' } });
```

Copying the whole project into a `v2` folder means fixing every bug twice.

**Change without a new version.** Add the new field beside the old one, move clients over, then remove the old field. This *expand and contract* approach returns for database migrations in Module 13.

**Retiring a version.** Announce it, send `Deprecation` and `Sunset` headers, measure who still calls it, contact them, then switch it off.

**Try it.** Add a middleware that sets a `Sunset` header on v1, and log which clients use it.

**Interview check.** Is adding a field to a response a breaking change?

---

## Lesson 13: Rate limiting

**In simple terms.** Limit how often one client may call, so one cannot spoil things for the rest.

| Algorithm | Idea | Note |
| --- | --- | --- |
| Fixed window | Count per minute | Simple; allows a double burst at the boundary |
| Sliding window | Weighs the previous window | Smoother |
| Token bucket | Tokens refill steadily | Allows short bursts; common in gateways |

**Limited by what?** An IP address before login; the user or API key after. Offices and mobile networks share one IP among many people, so IP limits should be generous.

**`trust proxy` is a security setting.** Behind a load balancer every connection comes from the balancer. The real address is in `X-Forwarded-For`, which *clients can also write*.

- Too low: all users share one limit, and one busy user blocks everyone.
- Too high, or `true`: clients invent addresses and avoid limits.

Set it to the exact number of proxies you control, here with `TRUST_PROXY_HOPS`.

**Tell clients.** Return 429 with `Retry-After`. The `RateLimit` headers let good clients slow down before they are refused.

**Different limits for different costs.** Login, password reset and search need tighter limits than reading a product.

**Limits of this version.** Counters live in one process. With four instances the true limit is up to four times higher. Module 7 moves them to Redis. Large attacks must be stopped earlier, at a CDN or firewall.

**Try it.** Add a limit of 5 per minute for image uploads only.

**Interview check.** Your limiter blocks all users at once after moving behind a load balancer. Why?

---

## Lesson 14: CORS

**In simple terms.** Browsers stop a page on one origin from reading responses from another, unless the server permits it. You have met this from the other side.

**What it is not.** CORS does not protect your API. curl, servers and mobile apps ignore it. It relaxes a rule that protects *browser users*. Authentication protects the API.

```mermaid
sequenceDiagram
  participant B as Browser, shop.example
  participant A as API
  B->>A: OPTIONS (preflight): may I send POST with JSON?
  A-->>B: Allow-Origin: https://shop.example
  B->>A: POST /v1/products
  A-->>B: 201 with Allow-Origin
```

A preflight is sent for JSON bodies, custom headers, and methods such as PATCH. Simple GETs and plain form posts have none. A blocked simple request **still reaches your server**; the browser only hides the answer. This is why CORS does not stop CSRF (Module 5).

**Rules**

- List exact origins. Never reflect whatever `Origin` arrives.
- With cookies, `*` is not allowed: you need the exact origin and `credentials: true`.
- Do not use loose patterns. `endsWith('shop.example')` also accepts `evilshop.example`.
- List headers that JavaScript needs to read in `exposedHeaders`, such as `x-request-id`.

**The simplest setup is none.** Serve the frontend and `/api` from one domain through a CDN or reverse proxy.

**Common mistakes**

- Debugging CORS when the server really returned a 500 without CORS headers. Look at the status first.
- Putting CORS after authentication, so preflights get a 401.

**Try it.** Send the preflight with curl and read the headers for an allowed and a forbidden origin.

**Interview check.** The request works in Postman but not in the browser. Explain.

---

## Lesson 15: Compression and HTTP caching

**In simple terms.** Send fewer bytes, or none.

**Compression.** JSON often shrinks by 70 to 90%. The middleware skips small bodies, where it does not pay, and images, which are already compressed. It costs CPU, so in production let the CDN or load balancer do it where possible and remove it from Node.js.

Security note: compressing a response that contains both a secret and attacker-controlled text can leak the secret (the BREACH attack). Keep tokens out of such bodies.

**HTTP caching**

| Header | Meaning |
| --- | --- |
| `Cache-Control: public, max-age=60` | Any cache may reuse it for 60 s |
| `Cache-Control: private` | Only the user's own browser |
| `Cache-Control: no-store` | Never store it: personal or sensitive data |
| `Cache-Control: immutable, max-age=31536000` | Never changes; for files with unique names |
| `ETag` | A fingerprint for asking "still the same?" |

```mermaid
sequenceDiagram
  participant C as Client
  participant S as API
  C->>S: GET /v1/products
  S-->>C: 200, ETag "abc", body
  C->>S: GET, If-None-Match "abc"
  S-->>C: 304, no body
```

Express adds an ETag automatically. It saves bandwidth, **not** server work: the handler still ran to compute the fingerprint. Saving work needs a cache in front (Module 7).

**The serious mistake.** A CDN caching a personal response with `public` serves one user's data to others. Default to `private` or `no-store` for anything behind login.

**Try it.** Give the public product list `max-age=30`. What will an admin who just edited a price see?

**Interview check.** What is the difference between `no-cache` and `no-store`? *(`no-cache` may be stored but must be checked before reuse.)*

---

## Lesson 16: OpenAPI and Swagger

**In simple terms.** OpenAPI is a machine-readable description of an API. Swagger UI turns it into an interactive page.

**Why bother?** It gives you documentation, generated clients, mock servers and contract tests from one file.

**The usual failure** is documentation that no longer matches. [openapi.ts](code/src/docs/openapi.ts) reduces that risk in two ways:

1. Schemas are produced from the *same* Zod objects that validate requests, using `z.toJSONSchema`.
2. A test calls every documented route and fails if one does not exist.

It does not catch the reverse, a route that nobody documented. That is one of the exercises.

| Approach | Good | Watch out |
| --- | --- | --- |
| Code first (used here) | One source of truth | Design happens while coding |
| Design first | Frontend and backend start together | Needs checks against the code |
| JSDoc comments | Quick to add | Drift silently |

Libraries can generate paths as well as schemas. They are optional; the manual version shows what they do.

**Security.** Here the docs are off in production. For a public API you would publish them. Hiding docs is not protection, but internal endpoints need not be advertised.

**Try it.** Generate a TypeScript client from `/openapi.json` using `openapi-typescript`, and use it in a React project.

**Interview check.** How do you keep documentation accurate over two years?

---

## Lesson 17: Logging and monitoring

**In simple terms.** One line per request, and a few numbers that show whether users are happy.

```json
{"level":30,"service":"shop-api","requestId":"abc-1","method":"GET","route":"/v1/products/:id","status":200,"ms":4,"aborted":false,"msg":"request"}
```

**Log the route pattern, not the URL.** `/v1/products/:id` groups all products into one line on a graph. Raw URLs create millions of distinct values, and query strings may hold personal data.

`aborted: true` marks a client that left before the answer. Many of these on one route usually mean it is too slow.

**What to watch: the four golden signals**

| Signal | For this API |
| --- | --- |
| Latency | p95 and p99 per route, successes and failures separately |
| Traffic | Requests per second |
| Errors | Share of 5xx, plus unusual jumps in 4xx |
| Saturation | Event-loop delay, memory, pool usage |

**4xx or 5xx?** Page someone for 5xx. A sudden rise in 400s after a deploy often means you broke a client. A rise in 401s may be an attack.

**Health checks.** `/livez` answers from memory. `/readyz` says whether to send traffic. Module 16 adds metrics and tracing.

**Common mistakes**

- Logging request bodies, which hold passwords and personal data.
- Logging one error in the repository, the service and the handler.

**Try it.** Add a warning for requests slower than 500 ms, with the route.

**Interview check.** What would you put on the one dashboard for this API?

---

## Official documentation

- [Express: production performance](https://expressjs.com/en/advanced/best-practice-performance.html) · [security](https://expressjs.com/en/advanced/best-practice-security.html) · [behind proxies](https://expressjs.com/en/guide/behind-proxies.html)
- [MDN: CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) · [MDN: HTTP caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Caching)
- [OpenAPI specification](https://spec.openapis.org/oas/latest.html) · [Helmet](https://helmetjs.github.io/) · [Multer](https://github.com/expressjs/multer) · [express-rate-limit](https://github.com/express-rate-limit/express-rate-limit)
- [OWASP: file upload cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)

[Next: practical examples](practical-examples.md)
