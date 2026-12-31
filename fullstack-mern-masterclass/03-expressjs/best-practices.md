# Module 3: best practices

## API design

| Do | Avoid | Because |
| --- | --- | --- |
| True status codes | 200 with `success: false` | Tools believe the status |
| One error shape with a stable `code` | A format per handler | Clients need one parser |
| Paging and a maximum on every list | "Return all" | Lists grow |
| Allowlist sort and filter fields | Passing the query to the database | Injection and slow scans |
| Strict input schemas | Ignoring unknown fields silently | Mass assignment, hidden mistakes |
| Integers for money | Decimals in floating point | Rounding errors |
| Additive changes | Renaming in place | Old clients break |

## Code

- App creation and server start are separate files.
- Services never see `req` or `res`.
- Handlers throw; one error handler responds.
- Handlers use validated input, never raw `req.body`.
- Let the database enforce uniqueness.
- Middleware order is deliberate, with comments that say why.

## Common mistakes

- Error middleware with three parameters.
- A missing `return` after sending a response.
- PATCH applying defaults meant for creation.
- `trust proxy` set to `true`.
- Believing CORS or hidden docs protect an API.
- Uploading before authenticating.

## Essential, useful, optional

| Level | Items |
| --- | --- |
| Essential | Validation, central errors, paging, status codes, Helmet, request IDs, integration tests |
| Useful | OpenAPI, cursor paging, ETags, rate limiting at the app |
| Optional | Swagger UI, in-app compression when a CDN exists, a controller class per feature |

## Review checklist

- [ ] Is each input part validated, with maximums?
- [ ] Is authentication ahead of expensive work?
- [ ] Which status does each failure give, and is there a test?
- [ ] Could this response contain a field it should not?
- [ ] Is the change backwards compatible?
- [ ] Is the list ordered by a unique key?
- [ ] Does the OpenAPI document still match?

[Next: production guide](production-guide.md)
