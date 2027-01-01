# Cheat sheet: Module 9

**Ask for every call: what if the answer is lost?**

**Payment:** amount from the database → Razorpay order → window → signature (`order|payment`, with *our* order ID) → status `captured` and amount → paid.

| Way to "paid" | Problem |
| --- | --- |
| Browser | Tab closed |
| Webhook | Outage, settings |
| Regular check | Slow, but reliable |

All three → one function → one transaction. Unusable money → refund with a fixed ID.

**Webhook:** raw body · its own secret · constant time · event ID · store · 200 · any order · disabled after 24 hours of failures.

**Idempotency key:** one per action · stored before the work · same → saved answer · running → 409 · other content → 422.

| Error | Repeat? |
| --- | --- |
| No answer, 5xx | Only if repeatable |
| 429 | Yes, after `Retry-After` |
| Other 4xx | No |

**From the outside in:** bulkhead → retry → circuit breaker → timeout.

**Retry:** 2–3 attempts · exponential · random · one layer · budget.
**Breaker:** closed → open → half-open, one trial · 404 does not count.

**Upload:** permission (type, size, 5 min) → direct to storage → check size and first bytes → ready. Remove abandoned ones.

**Email:** SPF, DKIM, DMARC · escape HTML · job · key. **SMS:** `+91…` · DLT template · limit countries, number, total.

**Search:** words (BM25) for codes and names · vectors for meaning · combine by rank.

**Speed:** measure → N+1 → index → fewer fields → keyset instead of `skip` → cache.

**Two at once:** condition in the update → unique index → version → transaction. Not: read, decide, write.
