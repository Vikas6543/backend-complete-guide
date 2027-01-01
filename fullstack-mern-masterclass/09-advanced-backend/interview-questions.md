# Module 9: interview questions

"Have you integrated payments?" is asked in almost every interview for a full stack position in India. The follow-up is always the same: "and what happens if the customer closes the browser?"

## Beginner

<details><summary>1. Describe a Razorpay payment.</summary>

The server creates a Razorpay order with the amount from the database. The browser opens the payment window with that order. After paying, it returns a payment ID and a signature. The server verifies the signature, checks status and amount, and marks the order as paid. Independently, a webhook reports the same.
</details>

<details><summary>2. Why not trust the success message in the browser?</summary>

Anyone can send that request. The signature proves that it comes from Razorpay, and the status shows that the money was captured. And the message may never arrive, because the tab was closed.
</details>

<details><summary>3. What does idempotent mean?</summary>

Doing it several times has the same effect as doing it once. Setting a status is idempotent, adding ₹100 is not. It matters because networks lose answers, so clients repeat requests.
</details>

<details><summary>4. What is a signed URL?</summary>

A link with a signature that allows one action on one file for a short time. The browser can upload directly to storage, without the secret key and without loading the API server.
</details>

<details><summary>5. What is the N+1 problem?</summary>

One query loads a list, then one more query runs for each item. With 200 items that is 201 queries. Load all related records with <code>$in</code>, a join, or a batch loader.
</details>

## Intermediate

<details><summary>6. How do you verify a webhook?</summary>

HMAC of the raw body with the webhook secret, compared in constant time. Then store the event under its unique ID, answer 200, and process it in the background. Repeats and a different order are normal.
</details>

<details><summary>7. How do you implement idempotency keys?</summary>

The client sends one key per action. The server stores it with a unique index before working, together with a fingerprint of the request. Finished: return the stored answer. Running: 409. Different content: 422. Entries expire after about a day. The inner layers need protection as well, in case a server dies in between.
</details>

<details><summary>8. Which requests may be repeated automatically?</summary>

Reading always. Writing only if it is idempotent by nature or through a key. Only for temporary errors: no answer, 5xx, 429. Two or three attempts, growing random waiting times, and at one layer only.
</details>

<details><summary>9. What does a circuit breaker do?</summary>

It counts failures of a service. Above a limit it stops calling and fails at once. After a pause it lets one trial through and closes again on success. This protects our resources and gives the other side time. Refusals such as 404 must not count.
</details>

<details><summary>10. How would you secure file uploads?</summary>

Login, limits for type, size and number, our own file names, a check of the first bytes, a private bucket, malware scan where others open the file, and downloads from another domain. Files are unusable until they have been checked.
</details>

<details><summary>11. How do you run a daily job on five servers only once?</summary>

Write "job and date" into the database with a unique ID: one server wins. Or let a queue or the platform schedule it. The job must still tolerate running twice, and an alert must report when it did not run.
</details>

## Advanced

<details><summary>12. You charged a card, and the request timed out. What now?</summary>

The outcome is unknown, so treat it as neither success nor failure. Repeat with the same idempotency key, or ask for the status by my own reference. Until then the payment stays in a "processing" state. A webhook or the regular check decides. Never simply charge again.
</details>

<details><summary>13. How do you guarantee that an order is marked as paid once, although three sources report it?</summary>

All go through one function. In a transaction it changes the order only if it is still pending, stores the payment ID, and queues the email under a fixed ID. Anyone who comes later sees that this payment is already recorded. A <em>different</em> payment for the same order is refunded.
</details>

<details><summary>14. Explain CAP.</summary>

If the network separates parts of a system, each operation must either refuse, to stay consistent, or answer with possibly old data. It is a choice per operation: stock is consistent, product descriptions stay available. Without a separation, the choice is between latency and consistency.
</details>

<details><summary>15. How does BM25 rank results?</summary>

By words that appear in the document: rare words count more, further repetitions add less and less, and long documents are corrected for their length. It finds words, not meanings.
</details>

<details><summary>16. When do you use vector search?</summary>

When words in question and answer differ: descriptions, support questions, similar products. For codes and names, keyword search is better. Usually I combine both by rank. I need the same model for documents and queries, a plan for recalculating, and a set of test queries.
</details>

## Scenario

<details><summary>17. A customer was charged twice.</summary>

First find out: two payments for one order, or two orders? Refund the second one now and inform the customer. Then the cause: two tabs, a repeated click without an idempotency key, or a retry without one. Finally, check how many others are affected, and add the automatic refund.
</details>

<details><summary>18. The email provider is down for three hours.</summary>

Emails are waiting in the queue, and orders continue. Login codes cannot wait, so they go through a second provider. Afterwards, send slowly, and drop what is no longer useful, such as expired codes.
</details>

<details><summary>19. Your product search finds too little.</summary>

Look at real queries without results. Typical causes: spelling, plural, synonyms, language mix such as Hindi words in Latin letters. Improve the analysis and add synonyms first, then spelling tolerance, then perhaps vectors. Measure with a fixed list of queries.
</details>

## Debugging

<details><summary>20. Webhooks return 400, although the secret is correct.</summary>

Most likely the signature is calculated from a parsed and re-created body, because <code>express.json()</code> ran first. Otherwise: API secret instead of webhook secret, test and live mixed up, a proxy that changes the body, or a hidden line break in the environment variable.
</details>

<details><summary>21. Every night at 02:00 the API is slow for ten minutes.</summary>

Something scheduled: a report, a backup, a clean-up, or an import that reads everything from the primary. Compare the schedule with slow queries. Then split the work into small parts, add an index, or read from a secondary.
</details>

<details><summary>22. Memory and open connections rise, and then everything fails. The CPU is idle.</summary>

Waiting, not calculating: a slow dependency without a timeout. Each waiting request holds memory and a connection. Add a timeout, a limit for parallel calls and a circuit breaker, and refuse early when overloaded.
</details>

## Coding

| Task | Look for |
| --- | --- |
| Retry with backoff | Random, limit, only useful errors ([retry.ts](code/src/resilience/retry.ts)) |
| Circuit breaker | Three states, one trial ([circuit-breaker.ts](code/src/resilience/circuit-breaker.ts)) |
| Limit parallel work | Errors release the place ([bulkhead.ts](code/src/resilience/bulkhead.ts)) |
| Verify a webhook in Express | Raw body, constant time ([app.ts](code/src/app.ts)) |
| Idempotent POST | Stored first, parallel requests ([idempotency.ts](code/src/idempotency/idempotency.ts)) |
| Inverted index | Same analysis for text and query ([keyword-search.ts](code/src/search/keyword-search.ts)) |
| Batch loader | One query per moment, per request ([batch-loader.ts](code/src/performance/batch-loader.ts)) |

## Architecture

<details><summary>23. Design the payment system of an online shop.</summary>

States for order and payment, with a short list of allowed changes. An adapter per provider. Checkout with an idempotency key. Three ways lead to one settling function in a transaction, with an outbox for email and delivery. Refunds as jobs with fixed IDs. A regular check, and a daily comparison with the settlement. Every event is stored unchanged for later questions. Alerts on the success rate per payment method. A second provider, once the volume justifies it.
</details>

<details><summary>24. Design uploading and playing videos.</summary>

Multipart upload directly to storage with signed URLs. When finished, a job converts the video into several qualities and short segments, with a state the interface can show. Delivery through a CDN with signed links. Limits per user, check of the content, removal of unfinished parts. Conversion runs on separate machines that grow with the queue.
</details>

<details><summary>25. Your service depends on five external APIs, each available 99.5% of the time.</summary>

If all are needed in each request, that gives about 97.5%, or 18 hours of failure per month. So ask for each: must the customer wait for it? Move what can wait into a queue, serve stored values, and leave out optional parts. Only what is really essential remains in the path, with timeout, breaker, and perhaps a second provider.
</details>

[Back to the module](README.md) · [Next: Module 10](../10-testing/README.md)
