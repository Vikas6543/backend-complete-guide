# Module 9: exercises

## Exercise 1: find the problems (45 min)

At least twelve.

```ts
app.use(express.json());
app.post('/pay', async (req, res) => {
  const order = await razorpay.orders.create({ amount: req.body.amount * 100, currency: 'INR' });
  res.json(order);
});
app.post('/verify', async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderId } = req.body;
  const expected = crypto.createHmac('sha256', SECRET).update(razorpay_order_id + '|' + razorpay_payment_id).digest('hex');
  if (expected == razorpay_signature) {
    await Order.updateOne({ _id: orderId }, { status: 'paid' });
    await sendEmail(req.body.email, 'Thank you');
    await axios.post('https://sms.example/send', { to: req.body.phone, text: 'Order paid' });
    res.json({ ok: true });
  }
});
app.post('/webhook', async (req, res) => {
  const signature = crypto.createHmac('sha256', SECRET).update(JSON.stringify(req.body)).digest('hex');
  if (signature !== req.headers['x-razorpay-signature']) return res.sendStatus(200);
  const payment = req.body.payload.payment.entity;
  await Order.updateOne({ razorpayOrderId: payment.order_id }, { status: payment.status });
  await generateInvoicePdf(payment);
  res.sendStatus(200);
});
```

<details><summary>Answers</summary>

1. The amount comes from the browser.
2. `amount * 100` with decimals: `1.1 * 100` is `110.00000000000001`.
3. No login, and no check that the order belongs to the user.
4. The Razorpay order is not stored, so nothing connects it with our order.
5. `/verify` uses the order ID from the browser, and `orderId` is independent of it: a signature for ₹1 pays for any order.
6. Comparison with `==`, not in constant time.
7. No check of status and amount.
8. With a wrong signature there is no answer at all: the request hangs.
9. Repeating it sends email and SMS again.
10. If the SMS fails, the customer sees an error although the order is paid.
11. No timeout for the SMS service.
12. Recipients come from the request: your server can be used to send spam.
13. The webhook signature is calculated from re-created JSON, not from the raw body.
14. It uses the API secret instead of the webhook secret.
15. An invalid signature is answered with 200, so a wrong secret remains unnoticed.
16. Events may arrive in another order: `failed` overwrites `captured`.
17. No protection against repeats.
18. The PDF is created before answering, so Razorpay may give up and send again.

</details>

## Exercise 2: what if the answer is lost? (30 min)

For each call: what happens if you repeat it, and how do you make that safe?

1. Create a Razorpay order
2. Create a refund
3. Send an SMS through MSG91
4. Delete a file from S3
5. Book a courier for a parcel (no idempotency key offered)

<details><summary>Answers</summary>

1. A second, unused order. Harmless.
2. Money is returned twice. Idempotency header with a fixed ID.
3. A second SMS. Acceptable for a login code; otherwise do not repeat automatically.
4. Nothing. Deleting is idempotent.
5. Two couriers. Before repeating, ask: "is there a booking with my reference number?" If the service offers no such search, hand unclear cases to a person.

</details>

## Exercise 3: partial refunds (90 min)

A customer returns one of three items. Extend the payment service.

- The sum of all refunds can never exceed the payment, even with two parallel requests.
- Repeating the same request returns money once.
- What is the ID of a refund now? `refund-<payment>` is no longer unique.

<details><summary>Hint</summary>Keep <code>refundedPaise</code> on the payment, and raise it with a condition in the update: <code>$expr</code> with <code>refundedPaise + amount ≤ amountPaise</code>. Queue the refund in the same transaction, with the ID of the <em>return</em>.</details>

## Exercise 4: orders that are never paid (60 min)

Cancel orders that are still unpaid after 30 minutes, and release their stock. What happens if the customer pays in minute 31? Use the scheduler, and test the case in which payment and cancellation happen at the same moment.

<details><summary>Hint</summary>Both change the order with the condition <code>status: 'pending'</code>. Exactly one wins. If the cancellation wins, <code>settle</code> already does the right thing.</details>

## Exercise 5: product images (2 h)

Create images in three sizes after an upload, in a background job with `sharp`. The product page must work while they do not exist yet. What happens if the job crashes after the second size?

## Exercise 6: reminder to unsubscribe (60 min)

Add a `marketing` type to the email part: consent with date and source, an unsubscribe link that works without login, and a check immediately before sending. Why must the link contain a signature, and not only the user's ID?

## Exercise 7: search for your shop (2 h)

Write 20 typical queries with the products you expect. Compare three variants: regular expression, MongoDB text index, and `KeywordIndex`. For each, count how often the right product is among the first three.

## Exercise 8: break your own client (60 min)

Write a small server that is randomly slow, fails, or cuts connections. Send 1,000 requests through `HttpClient`, and record: successes, number of calls, longest time. Change one setting at a time, and write down what you learn. Keep each run below a minute.

---

## Major project

Build [Project 2: E-commerce Backend](../projects/ecommerce-backend/README.md). Begin with the order and payment states on paper. For every arrow in the drawing, ask: what if this happens twice, or never?

[Next: best practices](best-practices.md)
