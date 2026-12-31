# Module 3: Express.js – Backend API Development

> **Status: written.** All code in `code/` is type-checked, tested and has been run on Node.js 24 with Express 5.

- **Phase:** 1 (Runtime and API foundations)
- **Estimated time:** 30 hours
- **Prerequisites:** Module 2 (configuration, logging, shutdown)

You have consumed many REST APIs. Now you design one that other people can rely on. The whole module is built around a single products API in [code/](code). Module 4 replaces its storage with MongoDB, and Module 5 replaces its API key with real authentication.

## Outcomes

1. Explain what happens to a request from socket to response.
2. Structure a project so that features stay independent.
3. Design URLs, methods and status codes that behave predictably.
4. Validate every input and return one consistent error shape.
5. Page through data correctly while it changes.
6. Accept file uploads safely.
7. Evolve an API without breaking its clients.
8. Document it from the same schemas that validate it.

## Lessons

| # | Lesson | Code |
| --- | --- | --- |
| 1 | [Express architecture](theory.md#lesson-1-express-architecture) | [app.ts](code/src/app.ts) |
| 2 | [Scalable project structure](theory.md#lesson-2-scalable-project-structure) | [src/](code/src) |
| 3 | [Routing](theory.md#lesson-3-routing) | [product.routes.ts](code/src/products/product.routes.ts) |
| 4 | [Controllers and services](theory.md#lesson-4-controllers-and-services) | [product.service.ts](code/src/products/product.service.ts) |
| 5 | [Middleware and the request lifecycle](theory.md#lesson-5-middleware-and-the-request-lifecycle) | [example](code/src/examples/01-middleware-order.ts), [middleware/](code/src/middleware) |
| 6 | [Centralized error handling](theory.md#lesson-6-centralized-error-handling) | [error-handler.ts](code/src/middleware/error-handler.ts) |
| 7 | [REST design, methods and status codes](theory.md#lesson-7-rest-design-methods-and-status-codes) | [product.routes.ts](code/src/products/product.routes.ts) |
| 8 | [Request validation](theory.md#lesson-8-request-validation) | [route.ts](code/src/http/route.ts), [product.schema.ts](code/src/products/product.schema.ts) |
| 9 | [Standardized responses](theory-operations.md#lesson-9-standardized-responses) | [product.routes.ts](code/src/products/product.routes.ts) |
| 10 | [Pagination, sorting and filtering](theory-operations.md#lesson-10-pagination-sorting-and-filtering) | [product.repository.ts](code/src/products/product.repository.ts) |
| 11 | [File uploads](theory-operations.md#lesson-11-file-uploads) | [image-store.ts](code/src/products/image-store.ts) |
| 12 | [API versioning](theory-operations.md#lesson-12-api-versioning) | [product.routes.ts](code/src/products/product.routes.ts) |
| 13 | [Rate limiting](theory-operations.md#lesson-13-rate-limiting) | [security.ts](code/src/middleware/security.ts) |
| 14 | [CORS](theory-operations.md#lesson-14-cors) | [security.ts](code/src/middleware/security.ts) |
| 15 | [Compression and HTTP caching](theory-operations.md#lesson-15-compression-and-http-caching) | [app.ts](code/src/app.ts) |
| 16 | [OpenAPI and Swagger](theory-operations.md#lesson-16-openapi-and-swagger) | [openapi.ts](code/src/docs/openapi.ts) |
| 17 | [Logging and monitoring](theory-operations.md#lesson-17-logging-and-monitoring) | [request-context.ts](code/src/middleware/request-context.ts) |

Then: [practical examples](practical-examples.md) → [exercises and mini project](exercises.md) → [best practices](best-practices.md) → [production guide](production-guide.md) → [interview questions](interview-questions.md)

## Setup

```bash
cd code
npm install
cp .env.example .env     # PowerShell: Copy-Item .env.example .env
npm test
npm run dev
```

Set `ADMIN_API_KEY` in `.env`, then open <http://localhost:3000/docs>.

If npm reports the wrong Node.js version, see [Troubleshooting](../01-javascript-typescript/README.md#troubleshooting), or start the server directly:

```bash
node --env-file=.env --import tsx src/server.ts
node --import tsx --test test/products.test.ts test/platform.test.ts
```

Data is held in memory, so it disappears when the server restarts. That is intentional until Module 4.

## Before Module 4

You are ready when you can explain why the error handler is registered last, why offset pages can skip rows, and why the service does not know what a status code is. Module 4 runs its own local MongoDB, so there is nothing to install.

[Previous: Module 2](../02-nodejs/README.md) · [Next: Module 4](../04-mongodb-mongoose/README.md) · [Roadmap](../ROADMAP.md)
