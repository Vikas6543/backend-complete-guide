# Module 9 theory, part 1: integrations

Lessons 1 to 11. [Part 2](theory-systems.md) covers search, performance, concurrency and fault tolerance.

So far, everything that mattered was under your control. Now other companies join in: a payment provider, a storage service, an SMS gateway. You cannot fix them, restart them, or include them in a transaction. One question guides the whole module:

> **I sent a request and got no answer. Did it happen?**

You cannot know. Good integrations are built so that it does not matter.

---

## Lesson 1: Payments with Razorpay

**In simple terms.** You never touch the card. The customer pays in a window that belongs to Razorpay, and Razorpay tells you the result. If card numbers reached your server, you would need an expensive security audit (PCI DSS).

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Your server
  participant R as Razorpay
  B->>S: checkout for order o1
  S->>S: read the amount from the database
  S->>R: create a Razorpay order
  R-->>S: order_123
  S-->>B: order_123, public key
  B->>R: pay in the Razorpay window
  R-->>B: payment ID, signature
  B->>S: confirm: payment ID, signature
  S->>S: check, mark as paid
  R->>S: webhook: payment.captured
  S->>S: already paid: nothing to do
```

**Words**

| Word | Meaning |
| --- | --- |
| Order (Razorpay) | "We expect ₹499 for this." One order can have several attempts |
| Payment | One attempt: `created`, `authorized`, `captured`, `refunded`, `failed` |
| Authorized | The money is reserved, but not yet yours |
| Captured | The money is coming to you. **Only now** ship the goods |
| Settlement | Razorpay transfers the collected money to your bank account |

Turn on automatic capture in the Razorpay dashboard, or capture within the time limit. Payments that are never captured go back to the customer.

**Rules for amounts**

1. **The amount comes from your database.** If the browser sends it, somebody will buy a laptop for ₹1.
2. **Whole numbers in paise.** Razorpay uses paise as well: ₹499 is `49900`.
3. **Compare the amount at the end** with the expected one.

**In the browser** (sketch, not covered by the tests):

```ts
const { data } = await post('/payments/checkout', { orderId }, { 'Idempotency-Key': key });
new Razorpay({
  key: data.keyId, order_id: data.providerOrderId,
  handler: (r) => post('/payments/confirm', { orderId, razorpay_payment_id: r.razorpay_payment_id, razorpay_signature: r.razorpay_signature }),
}).open();
```

**Our code** is in [razorpay.ts](code/src/payments/razorpay.ts) (the adapter) and [payment.service.ts](code/src/payments/payment.service.ts) (the rules). There is also an official `razorpay` package. We call the HTTP API directly, because then timeouts, retries and types are in our hands, and you can see what happens.

**What was tested?** Everything runs against [fake-razorpay.ts](code/src/payments/fake-razorpay.ts), a stand-in that can lose answers on purpose. It was not run against Razorpay itself. Before going live, go through the complete flow in Razorpay's test mode.

**Interview check.** Why create an order on the server before opening the payment window?

---

## Lesson 2: Payment verification

**In simple terms.** The browser says "I have paid". Anybody can say that. So Razorpay gives the browser a signature that only Razorpay and your server can calculate:

```text
signature = HMAC-SHA256( order_id + "|" + payment_id , your API secret )
```

Three details decide whether this is secure:

**1. Use the order ID from your database**, not the one from the browser. Otherwise: a customer once paid ₹1 for a sticker and kept the valid signature. Now they send it again with the laptop's order. The signature is genuine! But it belongs to another order, and with *your* ID it does not match.

**2. A valid signature is not the same as money.** It proves that the payment ID belongs to this order. Ask Razorpay for the payment and check that its status is `captured`.

**3. Compare in constant time** with `timingSafeEqual`, after checking the format, since it throws for different lengths.

**The browser is unreliable.** The phone loses its network right after paying, or the tab is closed. The browser's message is good for a quick "thank you" page. It must never be the only way.

**Try it.** Remove the signature check in `confirm`. Which attack does the failing test describe?

**Interview check.** The signature is correct. Which checks remain?

---

## Lesson 3: Webhook verification

Module 6 explained webhooks in general. Here are Razorpay's rules ([documentation](https://razorpay.com/docs/webhooks/)):

| Rule | Consequence |
| --- | --- |
| `X-Razorpay-Signature` is an HMAC of the **raw body** | `express.raw()` on this route, before `express.json()` |
| The webhook has its **own secret** | Not the API secret |
| `x-razorpay-event-id` is unique for each event | Use it to ignore repeats |
| Delivery is *at least once* | Repeats are normal |
| The order is not guaranteed | `payment.failed` of a first attempt may arrive after `captured` of the second |
| Any answer other than 2xx is repeated for 24 hours, then the webhook is **disabled** | Alert on failures, and check after an outage whether it is still active |

**Receive, store, answer.** Our route checks the signature, writes the event to a queue and answers 200. The work happens afterwards. If the database is down, we answer with an error, and Razorpay tries again. That is exactly what we want.

**Different secrets per environment.** Otherwise a test event could mark a real order as paid.

**Interview check.** What happens if your webhook endpoint is broken for two days?

---

## Lesson 4: The three ways to "paid"

| Way | Fast | Reliable |
| --- | --- | --- |
| Browser | Yes | No: tab closed |
| Webhook | Usually | Mostly: your outage, wrong settings |
| Regular check (*reconciliation*) | No | Yes: we ask |

All three end in **one** function, `settle()`. It may be called any number of times, in any order:

```mermaid
flowchart TD
  B[Browser] & W[Webhook] & C[Regular check] --> S[settle]
  S --> Q1{captured?}
  Q1 -->|no| P[processing]
  Q1 -->|yes| Q2{this payment<br/>already recorded?}
  Q2 -->|yes| D[paid, nothing to do]
  Q2 -->|no| Q3{amount right, order waiting,<br/>not paid before?}
  Q3 -->|yes| OK["one transaction:<br/>order paid, payment stored,<br/>email queued"]
  Q3 -->|no| R[queue a refund]
```

**The last box surprises many people.** Sometimes you have received money that you cannot use:

- The customer paid twice, in two tabs.
- The order was cancelled while the payment window was open.
- The amount does not match.

Do not ignore it and do not only log it. Give it back, automatically and once. The refund gets a fixed ID made from the payment ID, and Razorpay's `X-Refund-Idempotency` header makes repeating it safe.

**Why is creating an order repeatable, without such a header?** An order is only an expectation. If the answer is lost and we create a second one, nobody will ever pay the first. Ask for each call: *what does it cost if this happens twice?*

The demo (`npm run demo`) shows it:

```text
1. Razorpay stores the order, but its answer is lost
   repeated automatically: 2 orders exist at Razorpay, we use order_2
```

**A bug from writing this module.** The regular check worked with a limit of ten minutes. With a limit of zero, used in tests, it never ended: each payment that had just been checked was immediately due again. The limit is now calculated once, before the loop. For every loop over a changing collection, ask why it must end.

**Accounting.** Every day, compare your paid orders with the settlement report of the provider. Differences are normal at first, and each one teaches you something.

**Try it.** Remove the amount check in `settle`. Which test fails?

**Interview check.** A customer was charged, but the order says "pending". Name the possible reasons, and how your system repairs each one.

---

## Lesson 5: Idempotency

**In simple terms.** Press the button of a lift ten times: it still comes once. An operation is *idempotent* if doing it again changes nothing.

`GET`, `PUT` and `DELETE` are idempotent by definition. `POST` is not, and POST is what creates orders and payments.

**The idempotency key.** The client creates a random ID for each *action*, not for each attempt, and sends it again with every retry.

```mermaid
stateDiagram-v2
  [*] --> running: first request stores the key
  running --> done: answer saved
  running --> [*]: failed, key removed
  done --> done: same key, saved answer
  running --> running: same key, 409 try again shortly
```

[idempotency.ts](code/src/idempotency/idempotency.ts) handles these cases:

| Case | Answer |
| --- | --- |
| New key | Do the work and save the answer |
| Same key, finished | The saved answer, with the header `idempotency-replayed` |
| Same key, still running (double click) | 409 |
| Same key, *different* content | 422: a bug in the client |
| Server died in the middle | After a time limit, the next request takes over |
| Same key from another user | A different entry, since the user ID is part of it |

**The order matters.** The key is stored *before* the work, with a unique index. "Look first, then insert" would let two parallel requests through.

**A key at the door is not enough.** If a server dies after the work but before saving the answer, the work runs again. So the inner layers need their own protection: a unique index on `orderId`, a condition in the update, the provider's idempotency key. Think of it as layers, not as one lock.

**In React.** Create the key when the checkout page opens, and keep it in state. A new key for each click protects against nothing.

**Interview check.** Is a unique index enough, or do you need idempotency keys as well? *(The index prevents the duplicate. The key additionally gives the client the original answer instead of an error.)*

---

## Lesson 6: File upload architecture

Module 3 received files through Express. That is fine for small images. With large ones, each upload occupies memory, network and a connection of your API for minutes.

**Better: the file never touches your server.**

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Your server
  participant O as Storage
  B->>S: I want to upload: PNG, 2 MB
  S->>S: allowed? create a record "pending"
  S-->>B: signed URL, valid for 5 minutes
  B->>O: PUT the file
  B->>S: finished
  S->>O: size? first bytes?
  S->>S: record is "ready"
```

[upload.service.ts](code/src/files/upload.service.ts) contains the important decisions:

1. **Permission is narrow:** one file name, one type, one size, five minutes. If the browser sends something else, the signature does not match and the storage refuses.
2. **We choose the name.** A name from the client could overwrite a file or contain `../`.
3. **We do not believe the type.** Somebody can declare `image/png` and send HTML. So we read the first bytes before the file is usable.
4. **Two states.** Until the check, the file is "pending", and nobody else can see it.
5. **People close tabs.** A scheduled job removes unfinished uploads.

**What the check does not do.** The first bytes prove very little: a file can be a valid PNG and still be harmful. For files that other users open, scan for malware, create images anew with `sharp`, and serve downloads from *another domain* with `Content-Disposition: attachment`, so that a script cannot reach your cookies.

**One remaining gap:** the signed URL stays valid for its five minutes, so the file can be replaced *after* the check. For important files, copy the checked file to its final place, or allow writing only once.

**Large files** (videos) use *multipart upload*: many parts, in parallel, each with its own retry.

**Interview check.** How would you design uploads of 2 GB videos?

---

## Lesson 7: Object storage and Cloudinary

**Object storage** (Amazon S3, Cloudflare R2, MinIO) is a huge key-value store for files. There are no real folders, only names with slashes. You cannot change part of a file, only replace it. It is cheap, and practically never loses data.

**How can a URL grant permission?** With a signature. [s3.ts](code/src/files/s3.ts) calculates it in about 20 lines. The server does not talk to S3 for this: both sides know the secret and calculate the same HMAC from method, name, time and headers. The result is checked against the example in the [AWS documentation](https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html). In your project use the official `@aws-sdk/s3-request-presigner`.

**Settings that matter**

- Keep the bucket **private**. Public buckets are among the most common data leaks.
- CORS on the bucket, so that your website may upload.
- Lifecycle rules: delete old temporary files, move old ones to cheaper storage.
- A CDN in front for public files. Traffic out of S3 costs money, and is slower without one.

**Cloudinary** additionally processes images. The size is part of the URL:

```text
https://res.cloudinary.com/shop/image/upload/c_limit,w_400,f_auto,q_auto/products/kb-1
```

Here it limits the width to 400, chooses the best format for the browser, and a suitable quality. Uploads are signed too, by a different recipe: sorted parameters plus secret, then a hash, valid for one hour ([cloudinary.ts](code/src/files/cloudinary.ts)). It is checked against the example in [Cloudinary's documentation](https://cloudinary.com/documentation/authentication_signatures).

| | Object storage | Cloudinary or similar |
| --- | --- | --- |
| Stores | Anything | Images and video |
| Resizing | Your work | Included |
| Price | Low | Higher, per transformation and traffic |
| Choose it for | Documents, backups, large amounts | Product images with a small team |

With Next.js, `next/image` can do the resizing. Then plain storage is often enough.

**Interview check.** What exactly does a signed URL allow, and can you take it back? *(Only by deleting the file or the key that signed it. So keep it short.)*

---

## Lesson 8: Email

**In simple terms.** Sending is one HTTP call. Arriving in the inbox is the hard part.

**Deliverability.** Receiving servers check whether you are allowed to send for your domain:

| Record in DNS | Says |
| --- | --- |
| SPF | These servers may send for us |
| DKIM | Each email carries our signature |
| DMARC | What to do with emails that fail, and where to report it |

Without all three, you land in spam. Use a provider (Amazon SES, Resend, Postmark), not your own mail server.

**Two kinds of email**

| | Transactional | Marketing |
| --- | --- | --- |
| Example | Receipt, reset link | Newsletter |
| Permission | Comes with the order | Explicit consent |
| Unsubscribe | Not needed | Required, with one click |
| Delay | Seconds | Hours are fine |

Send them from different subdomains. If a campaign gets many complaints, login codes still arrive.

**In the code** ([email.ts](code/src/messaging/email.ts))

- A `Mailer` interface, and one adapter per provider.
- `key` is the same for every attempt. Resend ignores repeats within 24 hours.
- **Escape user input.** The customer's name in the HTML is user input, like on a web page.
- Always include a text version.
- Send from a job, never inside the request.

**Bounces and complaints** come back as webhooks. Stop writing to addresses that do not exist. Otherwise your reputation suffers, and with it the delivery of all other emails.

**Interview check.** Customers report that reset emails do not arrive. What do you check?

---

## Lesson 9: SMS

**In simple terms.** Like email, but each message costs money, and there are stricter rules.

**In India** you must register with a telecom operator's DLT platform: your company, a six-character sender name, and *every text* with its variables. So the code sends only a template ID and the values. Plan days for the approval.

[sms.ts](code/src/messaging/sms.ts) contains an adapter for MSG91. International alternatives are Twilio and Amazon SNS.

**Normalise numbers.** `98765 43210`, `+91-98765-43210` and `09876543210` are the same person. Store one form, `+919876543210`. Otherwise one person can have three accounts.

**An error can arrive with status 200.** Some providers answer `200 OK` with `{"type":"error"}`. Read the body. This is one reason for an adapter: the rest of your code only sees success or an exception.

**A second provider as a fallback.** Be careful with the word "failed":

| First provider | Did it send? | Use the second? |
| --- | --- | --- |
| 401, 400 | Surely not | Yes |
| Circuit breaker open | Not called | Yes |
| No answer, 500 | Unknown | Login code: yes. Advertisement: no |

**SMS pumping** is a fraud: bots request codes for thousands of expensive foreign numbers, and the fraudsters receive part of the fee. Protect yourself: allow only the countries you serve, limit per number, per IP address and *in total per hour*, and set a spending limit at the provider.

**Interview check.** Your SMS bill is ten times higher than last month. What happened?

---

## Lesson 10: Background processing

Modules 6 and 7 introduced queues. What is new here: **which queue for what?**

| | BullMQ (Redis) | Queue in MongoDB |
| --- | --- | --- |
| Add in the same transaction as the data | No, needs an outbox | **Yes** |
| Jobs per second | Thousands | Tens to hundreds |
| Features | Many | What you write |
| Extra system | Redis | None |

For payments, the first line decides. [mongo-queue.ts](code/src/jobs/mongo-queue.ts) writes "order is paid" and "send the email" in *one* transaction. Either both exist or neither does. It is an outbox and a queue in one, in about 60 lines.

**Two details**

- **Adding uses an upsert, not an insert.** Within a MongoDB transaction, a duplicate-key error cancels the whole transaction. The upsert simply finds the existing entry.
- **Each worker writes its own ID** into the entry. If a slow worker finishes after its time was up, its result no longer overwrites that of the next one.

**How often to look?** Every second is usually fine. To react at once, call `process()` directly after the transaction. The regular look-up then only catches what was left behind.

**Interview check.** When would you choose a database table as a queue instead of Redis or SQS?

---

## Lesson 11: Scheduled jobs

`setInterval` in three servers sends the daily report three times. And if all are restarting at 07:00, it is not sent at all.

[scheduler.ts](code/src/jobs/scheduler.ts) solves both. Time is divided into *slots*. Each server asks every few seconds "has the slot of 07:00 been done?" and tries to write `report@07:00` into the database. The ID is unique, so one server wins. If no server was running at 07:00, the slot is done at 07:02.

| Tool | Use when |
| --- | --- |
| BullMQ job schedulers | You use BullMQ anyway |
| EventBridge Scheduler, Kubernetes CronJob | The platform should do it |
| Slots in the database | No extra system |
| `node-cron` in the web process | Only with one server, or for harmless work |

**Rules**

- A scheduled job must be safe to run twice.
- Split the work. The 07:00 job should only *create* 10,000 small jobs.
- **Alert when a job did *not* run.** Errors are visible. Silence is not. Services such as Healthchecks expect a signal at each run and complain when it is missing.
- Time zones: 07:00 in India is 01:30 UTC. Our slots count in UTC. In countries with daylight saving, 02:30 happens twice on one day and never on another.

**Interview check.** How do you notice that a nightly backup has not run for three weeks?

[Next: part 2](theory-systems.md)
