# Module 9: production guide

## Before the first real payment

- [ ] Company verification (KYC) at Razorpay finished; live keys in a secrets manager
- [ ] Automatic capture switched on
- [ ] Webhook with its own secret; events `payment.captured` and `payment.failed`
- [ ] The complete flow tried in test mode, including closed windows and stopped servers
- [ ] A real payment of ₹1 made and refunded
- [ ] Support knows how to find a payment, and what to tell a customer
- [ ] Refund rules and contact details are on the website; providers require this

## What to watch

| Signal | Means |
| --- | --- |
| Share of successful payments, per method | The most important number. A drop from 85% to 60% for UPI is an incident, even if nothing throws an error |
| Orders found by the regular check | Should be close to 0. If it rises, webhooks are broken |
| Refunds because of "paid twice" | A problem in the interface |
| Webhook signature failures | Wrong secret, or an attack |
| Dead entries in the queues | A person must look |
| State of each circuit breaker | A provider has problems |
| SMS per hour, and cost | Fraud |
| Bounces and complaints | Your email reputation |

## Secrets and rotation

Create the new key, deploy it, and then delete the old one. For webhook secrets, accept both for a day, because repeated events may still carry the old signature.

## Changing a provider

If all provider words stay inside the adapter, changing it means writing a second adapter. Run both for a while: new payments to the new one, and old payments stay refundable at the old one. So store the provider's name with every payment from the beginning.

## Personal data

- Payment IDs may be logged. Card data never reaches you.
- Phone numbers and email addresses do not belong in logs.
- Files: decide how long you keep them. When an account is deleted, its files and backups are included.
- India's Digital Personal Data Protection Act and Europe's GDPR require a purpose and a time limit. Ask a lawyer for the details.

## Incident example: 312 customers paid, and got nothing

**Report.** On Monday morning, support has 40 messages: "money deducted, order pending".

**Evidence.** All payments since Saturday 02:10 are affected if the customer paid with UPI and did not return to the browser. The Razorpay dashboard shows that the webhook was *disabled* on Sunday at 02:10. The log of our load balancer shows 403 for every webhook since Saturday at 02:10.

**Cause.** On Saturday a new firewall rule was activated, which blocks requests without a browser identification. It blocked Razorpay. After 24 hours of failures, Razorpay disabled the webhook, as documented. Its warning email went to the address of a former colleague.

**Repair.** Exclude the webhook path from the rule. Enable the webhook again. Then ask Razorpay for the payments of all open orders, and pass them through the normal `settle`: 312 orders were paid, 9 had been cancelled meanwhile, and were refunded.

**Prevent**

1. The regular check every five minutes. With it, nobody would have noticed anything.
2. Alert: "no webhook for 30 minutes during the day".
3. Alert: orders found by the regular check.
4. Warnings from providers go to a team address.

**Lesson.** No part of our code was wrong. An integration also consists of the settings in between, and these are not covered by any test.

## Readiness checklist

- [ ] Every outgoing call: timeout, limited retries, plan for failure
- [ ] Every incoming webhook: signature, event ID, queue
- [ ] Regular comparison with the payment provider, and a daily one with the settlement
- [ ] Bucket private; uploads limited in type, size and number
- [ ] SPF, DKIM, DMARC; separate subdomain for marketing
- [ ] SMS: allowed countries, limits, spending cap
- [ ] Scheduled jobs: alert when one did not run
- [ ] Search index can be rebuilt completely
- [ ] Tested: each provider switched off for ten minutes

[Next: interview questions](interview-questions.md)
