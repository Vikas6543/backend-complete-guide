# Database design exercises

For each: list the queries, choose collections, decide embed or reference, write the indexes, and name the risk. Spend 30 minutes before reading the notes. There is no single right answer; the reasoning is what interviewers assess.

## 1. Product reviews

**Needs.** A product page shows the average, the count and the 5 most helpful reviews. Users page through all reviews, by newest. One review per user and product. Popular products have 50,000 reviews.

<details><summary>Design notes</summary>

- `reviews`: `{ _id, productId, userId, userName, stars, text, helpfulCount, createdAt }`. Referenced, because the list has no limit.
- On the product: `ratingCount` and `ratingSum`, updated with `$inc` in the same transaction as the review. Calculate the average when reading. A stored average alone cannot be updated correctly.
- Optional: embed the top 5 reviews in the product (*subset*), refreshed by a job.
- Indexes: unique `{ productId, userId }`; `{ productId, createdAt: -1, _id: -1 }`; `{ productId, helpfulCount: -1, _id: -1 }`.
- `userName` is copied. Decide whether a renamed user should change on old reviews, and if so update them in the background.
- **Risk:** a famous product's counters become a hot document. Collect votes and apply them in batches.

</details>

## 2. Hotel booking

**Needs.** Search for a room type free between two dates. Never double-book. Cancel a booking.

<details><summary>Design notes</summary>

- The obvious design, one document per booking with a check for overlaps, has a race: two overlapping bookings do not touch a common document, so even transactions may let both through.
- Better: `inventory`, one document per room type and night: `{ _id: 'hotel1:deluxe:2026-03-14', available: 4 }`. Booking three nights is a transaction of three conditional updates (`available: { $gte: 1 }`, `$inc: -1`) plus the booking. All or nothing, and conflicts are detected because the *same documents* are written.
- Update nights in date order to reduce conflicts.
- Dates are calendar days at the hotel, so store `YYYY-MM-DD`, not a moment in UTC.
- **Risk:** unpaid holds. Give them an expiry and return the nights with a job.

</details>

## 3. Chat

**Needs.** List my conversations with the last message and unread count. Page backwards through messages. Groups up to 500.

<details><summary>Design notes</summary>

- `conversations`: `{ _id, memberIds, lastMessage: { text, senderId, at } }`. The last message is an *extended reference* that saves a query per row.
- `messages`: `{ _id, conversationId, senderId, text, createdAt }`, index `{ conversationId, createdAt: -1, _id: -1 }`.
- `memberships`: `{ userId, conversationId, lastReadAt, unread, lastMessageAt }`, unique on user and conversation, plus `{ userId, lastMessageAt: -1 }`.
- **Risk:** each message in a 500-person group updates 500 membership documents. For large groups, count unread messages when reading. You will build this in Module 8.

</details>

## 4. Multi-tenant SaaS

**Needs.** 5,000 companies use one app. No company may ever see another's data. Some are 1,000 times larger than others.

<details><summary>Design notes</summary>

| Option | Isolation | Cost | Fits |
| --- | --- | --- | --- |
| Shared collections with `tenantId` | By code | Lowest | Most products |
| A database per tenant | Stronger | Many collections and indexes | Tens or hundreds of tenants |
| A cluster per tenant | Strongest | Highest | Regulated or very large customers |

- With shared collections, `tenantId` comes first in every index, including unique ones: `{ tenantId, email }`.
- Do not rely on each developer remembering the filter. Create repositories already bound to a tenant, and test that tenant A gets 404 for B's IDs.
- **Risk:** one huge tenant slows the rest. Add limits per tenant, and be able to move one out. This is Project 4.

</details>

## 5. Your orders project

Take your `orders` mini project from Module 3 and answer:

1. Which queries does each screen need, and which index serves each?
2. "My orders" and "all pending orders, oldest first" are different patterns. Do they share an index?
3. Which data is copied into the order, and why?
4. How large is a typical order document? The largest?
5. After five years there are 40 million orders. What do you archive, and how does a customer still find an old one?

Compare your answers with [order.model.ts](code/src/orders/order.model.ts).

[Next: practical examples](practical-examples.md)
