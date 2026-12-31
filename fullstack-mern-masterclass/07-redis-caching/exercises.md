# Module 7: exercises

## Exercise 1: find the problems (40 min)

At least ten.

```ts
app.get('/me/dashboard', auth, async (req, res) => {
  const redis = new Redis(process.env.REDIS_URL);
  const cached = await redis.get('dashboard');
  if (cached) return res.json(JSON.parse(cached));
  const data = await buildDashboard(req.user.id);
  await redis.set('dashboard', JSON.stringify(data));
  res.json(data);
});
app.patch('/products/:id', async (req, res) => {
  const keys = await redis.keys('product*');
  await redis.del(...keys);
  await Product.updateOne({ _id: req.params.id }, req.body);
  res.sendStatus(204);
});
async function chargeOnce(orderId: string) {
  if (await redis.get(`lock:${orderId}`)) return;
  await redis.set(`lock:${orderId}`, '1');
  await chargeCard(orderId);
  await redis.del(`lock:${orderId}`);
}
async function limit(ip: string) {
  const n = await redis.incr(ip);
  if (n === 1) await redis.expire(ip, 60);
  return n <= 100;
}
```

<details><summary>Answers</summary>

1. The key does not contain the user: everybody sees the first person's dashboard. This is the worst one.
2. A new connection per request, never closed.
3. No TTL.
4. If Redis is down, the page fails.
5. No protection against a stampede.
6. `KEYS` blocks Redis.
7. Deletes *all* products for one change, which also causes a stampede. If there are no keys, `DEL` without arguments is an error.
8. Invalidates before the update.
9. `req.body` goes unchecked into the update.
10. Lock: `GET` and `SET` are not atomic.
11. Lock without expiry: a crash blocks the order forever.
12. If the charge throws, the lock is never released. If it had a TTL, `DEL` could delete someone else's lock.
13. A Redis lock is the wrong tool for money. Use a unique record in the database and an idempotency key at the provider.
14. A crash between `INCR` and `EXPIRE` blocks that address forever.
15. The key is only the IP address, without a prefix.

</details>

## Exercise 2: choose the structure (20 min)

1. The last 20 searches of a user, without duplicates, newest first
2. A shopping cart
3. "How many different people saw this product today?" for 2 million products
4. Reminders that must be sent at a certain time
5. A code that is valid for five minutes
6. Whether a user was active on each day of the year

<details><summary>Answers</summary>

1. Sorted set with the time as score, trimmed with `ZREMRANGEBYRANK`. (A list would keep duplicates.)
2. Hash.
3. HyperLogLog per product and day.
4. BullMQ delayed jobs. By hand: a sorted set with the due time as score.
5. String with `EX`.
6. Bitmap: 366 bits.

</details>

## Exercise 3: cache or not? (30 min)

Decide on the strategy, the key and the TTL, and say what a customer sees in the worst case.

1. Product page, 5,000 reads per minute, 10 changes per day
2. Stock shown on that page
3. Stock check when the order is placed
4. The homepage list "new products"
5. "My orders", opened by each customer about once a week

<details><summary>Possible answers</summary>

1. Cache-aside with invalidation, `product:v1:{id}`, 10 minutes. Worst case: an old price for 10 minutes, if an invalidation fails. The order uses the real price anyway.
2. Separate key, 10 to 30 seconds. Worst case: "available", then a message at checkout.
3. Never from the cache. Conditional update in the database.
4. A list of IDs with 60 seconds, and products from the product cache.
5. No cache: almost every read would be a miss. An index is the answer.

</details>

## Exercise 4: the bug that all tests miss (60 min)

In [app.ts](code/src/app.ts), move `cache.invalidate(id)` above the database update. Run the tests: all pass. Explain the bug, then write a test that fails for the wrong order and passes for the right one.

*Hint:* a race cannot be tested with luck. Replace the products collection with an object whose `findOneAndUpdate` first lets another customer read.

<details><summary>Solution</summary>

```ts
test('someone reads while the price is being updated', async () => {
  const redis = await t.connect();
  const cache = new Cache(redis, { prefix: t.prefix(), ttlMs: 60_000, missingTtlMs: 5_000, onError: () => {} });
  let price = 100;
  const get = async () => ((await (await fetch(`${base}/products/kb`)).json()) as { data: Product }).data.pricePaise;
  // A stand-in for the collection: just before the update, another customer reads.
  const products = {
    findOne: async () => ({ _id: 'kb', name: 'Keyboard', pricePaise: price }),
    async findOneAndUpdate() { await get(); price = 90; return { _id: 'kb', name: 'Keyboard', pricePaise: price }; },
  } as unknown as Collection<Product>;
  const server = createApp({ redis, products, cache, orderConfirmed: async () => {}, onError: () => {} }).listen(0, '127.0.0.1');
  after(() => { server.closeAllConnections(); server.close(); });
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  await fetch(`${base}/products/kb`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"pricePaise":90}' });
  assert.equal(await get(), 90);
});
```

With the wrong order: the key is deleted → the other customer reads 100 and stores it → the database changes to 90 → the cache says 100 until the TTL ends. The imports are the same as in [app.test.ts](code/test/app.test.ts) and [sessions.test.ts](code/test/sessions.test.ts), with `const t = await setupRedis()`.

</details>

## Exercise 5: serve old, renew in the background (90 min)

Extend `Cache`: a value has a *fresh* time and a longer *stale* time. After the fresh time, answer at once with the old value, while one request renews it. This is called *stale-while-revalidate*.

- Who catches errors of the background load?
- What must `invalidate` do so that an old value is not served after an update?
- Test it with two `Cache` objects.

## Exercise 6: device list (60 min)

Add `list(userId)` to the session store: device, creation time, last use. Expired sessions must disappear from the list. Decide where to store the index, and what happens when it and the sessions disagree.

<details><summary>Hint</summary>A sorted set per user with the expiry time as score. Remove old entries with `ZREMRANGEBYSCORE` before reading. The sessions remain the truth, and the list is only for display.</details>

## Exercise 7: outbox to BullMQ (90 min)

Connect the outbox of [Module 6](../06-backend-architecture/code/src/messaging/outbox.ts) with the email queue of this module. Use the message ID as `jobId`. Test: call the relay twice for the same message, as after a crash, and show that one email is sent.

---

## Mini project: make your API ready for three servers (5–7 h)

Take your API from Module 4 or 5.

1. Measure the three slowest or most frequent routes first. Write the numbers down.
2. Cache *one* of them, with invalidation, and measure again.
3. Move the rate limits to Redis. Decide per route what happens when Redis is down.
4. Send emails through BullMQ, in a separate worker process.
5. Start three copies on different ports. Show that limits are shared, and that an update on one is visible on the others.
6. Stop Redis while requests are running. The product pages must keep working.

**Done when** you can show measurements from before and after, and a list of what is lost if Redis restarts empty.

[Next: best practices](best-practices.md)
