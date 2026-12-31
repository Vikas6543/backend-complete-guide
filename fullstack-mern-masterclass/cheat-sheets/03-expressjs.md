# Cheat sheet: Module 3

**Middleware order:** request ID and log → health → Helmet → CORS → compression → rate limit → body parser → auth → validation → handler → not found → error handler (four parameters).

| Situation | Status |
| --- | --- |
| Created | 201 and `Location` |
| Accepted for later | 202 |
| Deleted, nothing to say | 204 |
| Bad input | 400 |
| Not logged in / not allowed | 401 / 403 |
| Missing | 404 |
| Duplicate, or wrong state | 409 |
| Too large / wrong type / too many | 413 / 415 / 429 |
| Our bug / overloaded or stopping | 500 / 503 |

| Need | Choice |
| --- | --- |
| Page numbers | Offset |
| Feed or export | Cursor on a unique order |
| "More pages?" | Fetch `limit + 1` |
| Money | Integer, smallest unit |
| Block unknown fields | `z.strictObject` |
| Unique values | Database index, then 409 |
| Safe POST retry | `Idempotency-Key` |

**Express 5:** async errors are forwarded · `req.query` is read-only · wildcards need names (`/*splat`).

**Uploads:** auth first · limit size · check bytes · generate the name · `nosniff`.

**Caching:** public data `public, max-age` · personal data `private` or `no-store` · unique file names `immutable`.
