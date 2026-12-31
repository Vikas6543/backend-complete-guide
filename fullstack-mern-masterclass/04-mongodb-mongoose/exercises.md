# Module 4: exercises

## Exercise 1: predict the index use (20 min)

Index: `{ status: 1, createdAt: -1, total: 1 }`. For each, say whether the index helps, and whether an in-memory sort is needed.

1. `find({ status: 'paid' }).sort({ createdAt: -1 })`
2. `find({ status: 'paid', total: { $gt: 100 } }).sort({ createdAt: -1 })`
3. `find({ createdAt: { $gt: d } })`
4. `find({ status: 'paid' }).sort({ total: 1 })`
5. `find({ status: { $in: ['paid', 'shipped'] } }).sort({ createdAt: -1 })`
6. `find({ status: 'paid' }).sort({ createdAt: 1 })`

<details><summary>Answers</summary>

1. Fully; no sort. 2. Yes; no sort; `total` is checked within the index. 3. No, the prefix is missing. 4. Used for the filter, but it must sort. 5. Yes: MongoDB can merge one sorted scan per value. 6. Yes: the index is read backwards. Check all of them with `explain`.

</details>

## Exercise 2: find the problems (30 min)

```ts
app.post('/buy', async (req, res) => {
  await mongoose.connect(process.env.DB!);
  const product = await Product.findOne({ _id: req.body.id });
  if (product!.stock > 0) {
    product!.stock = product!.stock - req.body.quantity;
    await product!.save();
    await Order.create({ user: req.body.userId, price: req.body.price });
  }
  res.send('ok');
});
```

<details><summary>Answers</summary>

1. Connects on every request.
2. No validation: `id` may be an operator object, and `quantity` may be negative, which *adds* stock.
3. Compares stock to 0 instead of to the quantity.
4. Read, change, write: overselling.
5. The price comes from the client.
6. The user ID comes from the client.
7. No transaction: stock falls, but the order may fail.
8. A missing product crashes.
9. It answers "ok" even if nothing was sold.
10. No protection against a double click.

</details>

## Exercise 3: reports (90 min)

Write pipelines, with a test for each, on the `orders` collection:

1. Revenue per day for the last 30 days, **including days with none**. *(Hint: `$densify`.)*
2. The three best-selling products per category.
3. Customers who ordered in January but not in February.
4. The median order value.

For each, use `explain` and say which index helps.

## Exercise 4: archive safely (60 min)

Write a script that moves delivered orders older than two years to `orders_archive`. It must be safe to stop and start again at any moment, must not overload the database, and must never lose an order.

<details><summary>Hint</summary>Work in small batches by <code>_id</code>. Copy with upserts, verify, then delete exactly the verified IDs. Pause between batches.</details>

## Exercise 5: a zero-downtime schema change (60 min)

Replace `pricePaise` with `price: { amount, currency }` in the database while old and new versions of the app run together. Write the steps, then the code for each.

<details><summary>Outline</summary>

1. Deploy code that writes both and reads the old one.
2. Copy old documents in batches.
3. Deploy code that reads the new one.
4. Deploy code that stops writing the old one.
5. Remove the old field.

At each point, ask whether you could still roll back.

</details>

---

## Mini project: orders on MongoDB

**Time:** 8 hours. Continue your orders API from Module 3.

1. Add HTTP routes over [order.store.ts](code/src/orders/order.store.ts), or adapt your own service and use the store only for comparison.
2. Cursor paging for a customer's orders, with a plan test like the one in [repository.test.ts](code/test/repository.test.ts).
3. Status changes as conditional updates, so invalid or repeated changes cannot happen.
4. A `statusHistory` array: `{ status, at, by }`. Why is embedding safe here?
5. An admin report: revenue by month and category.
6. A job that cancels orders left unpaid for 30 minutes, using the `open_orders` index. It must be harmless if two instances run it at once.
7. Load 200,000 orders and record `explain` results for your three main queries.

**Done when**

- [ ] 50 parallel buyers cannot oversell
- [ ] Cancelling and paying at the same moment gives exactly one winner
- [ ] No list query uses `COLLSCAN` or an in-memory `SORT`
- [ ] `DECISIONS.md` explains your embed and reference choices

[Next: best practices](best-practices.md)
