# Module 3: exercises

Work in a copy or a branch of [code/](code). Write a failing test before each change.

## Exercise 1: review this route (30 min)

Find at least seven problems.

```ts
app.get('/api/getProducts', async (req, res) => {
  try {
    const products = await db.products.find(req.query).sort(req.query.sort);
    res.json({ success: true, products });
  } catch (e) {
    res.status(200).json({ success: false, error: e.message });
  }
});
app.post('/api/product/delete', async (req, res) => {
  await db.products.deleteOne({ _id: req.body.id });
  res.json({ success: true });
});
app.use(cors());
```

<details><summary>Answers</summary>

1. No limit: it returns every product.
2. `req.query` goes straight to the database, allowing operator injection and arbitrary filters.
3. Sorting on any field.
4. Failure is reported with status 200.
5. `e.message` exposes internals.
6. A verb in the URL, and deletion through POST instead of `DELETE /products/:id`.
7. No authentication on deletion.
8. No validation of `id`.
9. No difference between deleted and not found.
10. `cors()` is registered after the routes, so it does not apply to them, and it allows every origin.
11. No version in the path.

</details>

## Exercise 2: design first (30 min)

On paper, design endpoints for product reviews: list, create, edit your own, delete (author or admin), and mark as helpful. Give method, URL, status codes and paging style.

<details><summary>One good answer</summary>

- `GET /v1/products/:id/reviews?cursor=`: 200, by cursor, newest first
- `POST /v1/products/:id/reviews`: 201; 409 if this user already reviewed it
- `PATCH /v1/reviews/:reviewId`: 200; 403 if not the author
- `DELETE /v1/reviews/:reviewId`: 204; 403
- `PUT /v1/reviews/:reviewId/helpful`: 204. PUT, because marking twice must count once. `DELETE` on the same URL removes the mark.

</details>

## Exercise 3: a price range check (30 min)

Return 400 when `minPrice` is greater than `maxPrice`, on v1 and v2, without repeating the rule. Note what happens to `queryParams` in [openapi.ts](code/src/docs/openapi.ts).

## Exercise 4: a request timeout (45 min)

Write `requestTimeout(ms)`: if no response has started in time, answer 503. Clear the timer when the response ends.

Then answer: the client has its 503, but is the handler still running? What would really stop it?

<details><summary>Answer</summary>Yes, it is still running, and may even finish a write. Give each request an <code>AbortSignal</code> and pass it to the calls the handler makes.</details>

## Exercise 5: safe concurrent edits (60 min)

Two admins open the same product, and the second save silently overwrites the first. Send an `ETag` based on `updatedAt` with `GET /:id`, require `If-Match` on PATCH, and return 412 when it does not match, or 428 when it is missing.

Where must the comparison happen so that it is truly safe? *(In the same storage operation as the update. Module 4 calls this optimistic concurrency.)*

## Exercise 6: find undocumented routes (45 min)

The current test proves that documented routes exist. Prove the opposite: list the routes registered on the routers and fail if one is missing from the OpenAPI document.

---

## Mini project: orders

**Time:** 8 to 10 hours. This is your main assignment. The code continues into Modules 4 and 5.

| Endpoint | Behaviour |
| --- | --- |
| `POST /v1/orders` | Create from `[{ productId, quantity }]` |
| `GET /v1/orders/:id` | One order |
| `GET /v1/orders` | Cursor paging, filter by `status` |
| `POST /v1/orders/:id/cancel` | Only while `pending` |
| `PATCH /v1/orders/:id/status` | Admin; only allowed transitions |

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> paid
  pending --> cancelled
  paid --> shipped
  shipped --> delivered
```

**Rules**

1. The server calculates prices. If a client sends a price, reject the request.
2. An order stores a *copy* of each product's name and price. Later price changes must not alter old orders.
3. Creating an order reduces stock. If any item lacks stock, nothing changes and the answer is 409, naming the product.
4. Cancelling returns the stock. Cancelling twice must not return it twice.
5. Invalid transitions give 409.
6. At most 50 lines per order. Merge or reject repeated products; document which.

**Structure.** `src/orders/`, with the same files as `products/`. Orders may use `ProductService`, not its repository.

**Deliverables**

- [ ] Endpoints, schemas and OpenAPI entries
- [ ] Tests for every rule, including two orders competing for the last item
- [ ] A short `DECISIONS.md` with three choices you made and their trade-offs

**Think about.** In memory, code between two `await`s cannot be interrupted, so rule 3 is manageable. With a database and four servers it is not. Write down how you *think* it should be solved, then compare after Module 4.

There is no reference solution. Send me your code for a review when the tests pass.

[Next: best practices](best-practices.md)
