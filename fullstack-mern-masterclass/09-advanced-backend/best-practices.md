# Module 9: best practices

## Rules

| Do | Avoid | Because |
| --- | --- | --- |
| Amount from the database | From the browser | Somebody will pay ₹1 |
| Browser, webhook *and* a regular check | One way | Each one can be missing |
| One function that marks as paid | Three copies of the logic | They will differ |
| Refund unusable payments automatically | A line in the log | It is the customer's money |
| Separate "refused" and "no answer" | One `catch` for everything | The next step is different |
| Fixed ID for every outgoing action | A new ID for each attempt | Repeats become duplicates |
| Receive, store, answer 200 | Work inside the webhook | Timeouts cause repeats |
| Signed URLs for files | Large files through the API | Memory and connections |
| Read the first bytes | Trust the file type | It is chosen by the client |
| One HTTP client per service, with limits | `fetch` anywhere | No timeout, no breaker |
| Random waiting times | Fixed ones | All return together |
| Measure, then optimise | Guess | Guesses are usually wrong |

## Common mistakes

- `express.json()` before the webhook route.
- The same webhook secret in test and production.
- Retrying a POST after a timeout without an idempotency key.
- Provider error messages passed on to customers.
- A test suite in which the provider always answers correctly.
- Scheduled jobs on every server.
- A circuit breaker that counts 404.
- Loops that only end when "nothing is due", while the work itself makes things due.

## Essential, useful, optional

| Level | Items |
| --- | --- |
| Essential | Signature checks, idempotency, timeouts, background jobs, direct uploads with a check, N+1 |
| Useful | Reconciliation, circuit breaker, retry budget, fallback for SMS, hybrid search |
| Depends | Own search engine, image service, second payment provider |
| Rarely needed at first | Vector database, service mesh, multi-region |

## Review checklist

- [ ] What happens if this answer is lost?
- [ ] What happens if this runs twice, or at the same moment as that?
- [ ] Is there a timeout, and is it shorter than that of our caller?
- [ ] Which error is repeated, and by which layer?
- [ ] What does the customer see when this service is down?
- [ ] Does a secret or a customer's data end up in a log or URL?
- [ ] Is there a test in which the other side misbehaves?

[Next: production guide](production-guide.md)
