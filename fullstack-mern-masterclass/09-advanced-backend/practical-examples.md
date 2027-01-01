# Module 9: practical examples

Run from the `code` folder.

| Command | Shows |
| --- | --- |
| `npm run demo` | Payments while nearly everything goes wrong |
| `npm run ex src/examples/01-n-plus-one.ts` | 202 queries become 4 |
| `npm run ex src/examples/02-deep-pages.ts` | Why `skip` becomes slow |
| `npm run ex src/examples/03-last-item.ts` | 50 pieces sold out of 10 |
| `npm run ex src/examples/04-search.ts` | Words, meaning, and both |

## The demo

```text
1. Razorpay stores the order, but its answer is lost
   repeated automatically: 2 orders exist at Razorpay, we use order_2
2. The customer pays and closes the browser. The webhook arrives three times
   processed: 1 | order: paid | emails to send: 1
3. Another customer: no browser answer and no webhook at all
   order before the regular check: pending
   order after it:                 paid
4. The order was cancelled while the customer was paying
   result: refunding
   refunds at Razorpay, although the first answer was lost: 1
```

Each of the four cases happens in real shops every week. Read [demo.ts](code/src/demo.ts) next to the output.

## Endpoints

| Method and path | Purpose |
| --- | --- |
| `POST /payments/checkout` | Needs the header `Idempotency-Key`. Returns what the payment window needs |
| `POST /payments/confirm` | 200 if paid, 202 if it takes longer |
| `POST /webhooks/razorpay` | For Razorpay only |
| `POST /uploads`, `POST /uploads/:id/finish` | Direct upload |

## Starting the workers

The services offer methods, and something must call them regularly. This sketch for your start file is not covered by the tests:

```ts
const scheduler = new Scheduler(db);
const every = (ms: number, work: () => Promise<unknown>) => setInterval(() => void work().catch(logError), ms);

every(1_000, () => payments.processWebhooks());
every(5_000, () => payments.processRefunds());
every(1_000, () => payments.messages.process(async ({ orderId }) => mailer.send(await buildEmail(orderId))));
every(10_000, () => scheduler.runDue('reconcile', 5 * 60_000, async () => { await payments.reconcile(); }));
every(10_000, () => scheduler.runDue('clean-uploads', 3600_000, async () => { await uploads.removeAbandoned(); }));
```

In a worker process, separate from the web server. On `SIGTERM`, clear the timers and wait for running work (Module 2).

## Reading guide

1. [http-client.ts](code/src/resilience/http-client.ts). The two error classes at the top are the key to the rest.
2. [payment.service.ts](code/src/payments/payment.service.ts). Start at the bottom, with `#settle`.
3. [payments.test.ts](code/test/payments.test.ts). The names of the tests are a list of what can go wrong with money.
4. [fake-razorpay.ts](code/src/payments/fake-razorpay.ts). A stand-in that can fail is worth more than a mock that always works.
5. [s3.ts](code/src/files/s3.ts), if you want to know what is inside a signed URL.

## Trying the real Razorpay

1. Create a free account and switch to test mode. Generate test keys.
2. Put the keys into `.env`. Never into Git, and never into the frontend: only the key *ID* is public.
3. Your computer is not reachable from the internet, so use a tunnel, such as `ngrok http 3000` or `cloudflared`, and enter its address as the webhook.
4. Pay with the [test cards](https://razorpay.com/docs/payments/payments/test-card-details/). Also try a failed payment and closing the window.
5. Stop your server, pay, and start it again. Does the order become "paid"?

[Next: exercises](exercises.md)
