# Module 9: Advanced Backend Engineering

> **Status: written.** The code in `code/` is type-checked, tested and has been run on Node.js 24 with a real MongoDB. Razorpay, S3, Resend and MSG91 are replaced by local stand-ins: no request was sent to the real services. The signatures for S3 and Cloudinary match the official examples.

- **Phase:** 3 (Architecture and integrations)
- **Estimated time:** 35 hours
- **Prerequisites:** Modules 4 to 7

You can build an API. Now it has to work with systems that do not belong to you: they are slow, repeat themselves, lose answers, and sometimes take the customer's money without telling you. This module is about code that stays correct anyway. It is also the part that separates a payment integration from a tutorial in an interview.

## Outcomes

1. Take payments so that each order is paid exactly once, even if answers are lost.
2. Verify signatures and webhooks, and repair missing events.
3. Make any POST safe to repeat.
4. Receive files without letting them pass through your server.
5. Send email and SMS reliably, and protect yourself against fraud.
6. Choose between keyword search, vector search and a combination.
7. Find and fix slow endpoints with measurements.
8. Combine timeout, retry, circuit breaker and bulkhead in the right order.

## Lessons

| # | Lesson | Code |
| --- | --- | --- |
| 1 | [Payments with Razorpay](theory.md#lesson-1-payments-with-razorpay) | [razorpay.ts](code/src/payments/razorpay.ts) |
| 2 | [Payment verification](theory.md#lesson-2-payment-verification) | [payment.service.ts](code/src/payments/payment.service.ts) |
| 3 | [Webhook verification](theory.md#lesson-3-webhook-verification) | [app.ts](code/src/app.ts) |
| 4 | [The three ways to "paid"](theory.md#lesson-4-the-three-ways-to-paid) | [payment.service.ts](code/src/payments/payment.service.ts) |
| 5 | [Idempotency](theory.md#lesson-5-idempotency) | [idempotency.ts](code/src/idempotency/idempotency.ts) |
| 6 | [File upload architecture](theory.md#lesson-6-file-upload-architecture) | [upload.service.ts](code/src/files/upload.service.ts) |
| 7 | [Object storage and Cloudinary](theory.md#lesson-7-object-storage-and-cloudinary) | [s3.ts](code/src/files/s3.ts), [cloudinary.ts](code/src/files/cloudinary.ts) |
| 8 | [Email](theory.md#lesson-8-email) | [email.ts](code/src/messaging/email.ts) |
| 9 | [SMS](theory.md#lesson-9-sms) | [sms.ts](code/src/messaging/sms.ts) |
| 10 | [Background processing](theory.md#lesson-10-background-processing) | [mongo-queue.ts](code/src/jobs/mongo-queue.ts) |
| 11 | [Scheduled jobs](theory.md#lesson-11-scheduled-jobs) | [scheduler.ts](code/src/jobs/scheduler.ts) |
| 12 | [Full-text search](theory-systems.md#lesson-12-full-text-search) | [keyword-search.ts](code/src/search/keyword-search.ts) |
| 13 | [Vector search](theory-systems.md#lesson-13-vector-search) | [vector-search.ts](code/src/search/vector-search.ts) |
| 14 | [API performance](theory-systems.md#lesson-14-api-performance) | [batch-loader.ts](code/src/performance/batch-loader.ts) |
| 15 | [Database optimization](theory-systems.md#lesson-15-database-optimization) | [02-deep-pages.ts](code/src/examples/02-deep-pages.ts) |
| 16 | [Concurrency](theory-systems.md#lesson-16-concurrency) | [03-last-item.ts](code/src/examples/03-last-item.ts) |
| 17 | [Distributed systems fundamentals](theory-systems.md#lesson-17-distributed-systems-fundamentals) | – |
| 18 | [Fault tolerance](theory-systems.md#lesson-18-fault-tolerance) | [http-client.ts](code/src/resilience/http-client.ts) |
| 19 | [Retries](theory-systems.md#lesson-19-retries) | [retry.ts](code/src/resilience/retry.ts) |
| 20 | [Circuit breakers](theory-systems.md#lesson-20-circuit-breakers) | [circuit-breaker.ts](code/src/resilience/circuit-breaker.ts) |

Then: [practical examples](practical-examples.md) → [exercises](exercises.md) → [best practices](best-practices.md) → [production guide](production-guide.md) → [interview questions](interview-questions.md) → **[Project 2](../projects/ecommerce-backend/README.md)**

## Setup

From this module on, the repository contains only `package.json`, without a lock file. Install the packages when you want to run the code:

```bash
cd code
npm install
npm test
npm run demo
```

No account with any provider is needed. Commit the `package-lock.json` in your own projects, as explained in [Module 2](../02-nodejs/theory-operations.md#lesson-9-npm-and-dependency-management).

If npm reports the wrong Node.js version, see [Troubleshooting](../01-javascript-typescript/README.md#troubleshooting), or run directly:

```bash
node --import tsx src/demo.ts
node --import tsx --test test/payments.test.ts
```

## Further reading

- [Razorpay: integration steps](https://razorpay.com/docs/payments/server-integration/nodejs/integration-steps/) and [webhooks](https://razorpay.com/docs/webhooks/best-practices/)
- [Stripe: designing robust APIs with idempotency](https://stripe.com/blog/idempotency)
- [AWS Builders' Library: timeouts, retries and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)
- [MongoDB Search](https://www.mongodb.com/docs/atlas/atlas-search/) and [Vector Search](https://www.mongodb.com/docs/atlas/atlas-vector-search/vector-search-overview/)
- [Martin Fowler: Circuit Breaker](https://martinfowler.com/bliki/CircuitBreaker.html)

## Before Module 10

Build **[Project 2](../projects/ecommerce-backend/README.md)** now, or after Module 10. You are ready when you can answer, for every call to another service in your code: what happens if the answer is lost?

[Previous: Module 8](../08-realtime-applications/README.md) · [Next: Module 10](../10-testing/README.md) · [Roadmap](../ROADMAP.md)
