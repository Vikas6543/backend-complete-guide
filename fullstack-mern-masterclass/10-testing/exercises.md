# Module 10: exercises

## Exercise 1: what is wrong with these tests? (40 min)

```ts
let order: Order;
it('works', async () => {
  order = await service.place(input);
  expect(order).toBeTruthy();
});
it('cancels', async () => {
  await service.cancel(order.id);
  expect(repository.changeStatus).toHaveBeenCalled();
});
it('total is right', () => {
  expect(priceCart(lines, null).totalPaise).toBe(lines.reduce((s, l) => s + l.pricePaise * l.quantity, 0) + DELIVERY_PAISE);
});
it('rejects unknown products', () => {
  expect(service.place({ lines: [{ productId: 'x', quantity: 1 }] })).rejects.toThrow();
});
it('sends the email', async () => {
  service.place(input);
  await sleep(500);
  expect(mailer.send).toHaveBeenCalled();
});
it('coupon is valid', () => {
  expect(checkCoupon(coupon, 1000, new Date())).toBeNull();
});
it('handles errors', async () => {
  try { await service.place(bad); } catch (e) { expect(e.code).toBe('INVALID'); }
});
```

<details><summary>Answers</summary>

1. "works" says nothing, and `toBeTruthy` accepts almost anything.
2. The second test needs the first: it fails alone, or in another order.
3. It checks a call, not the result. A wrong status would stay unnoticed.
4. The expected value repeats the formula from the code.
5. `await` is missing before `expect(…).rejects`: it can never fail.
6. Waiting for a fixed time: slow and flaky.
7. Depends on today's date, and will fail when the coupon expires.
8. If `place` does *not* throw, no expectation runs, and the test is green. Use `rejects`.

</details>

## Exercise 2: choose the level (20 min)

Unit, integration or E2E?

1. 18% tax is rounded correctly
2. An administrator can delete products, a customer cannot
3. The search finds "Keyboards" when typing "keyboard", using a text index
4. The container starts with the production settings
5. A webhook that arrives twice is processed once
6. The date in the email is shown in the customer's time zone

<details><summary>Answers</summary>1. Unit. 2. Integration over HTTP. 3. Integration with a real database. 4. E2E or smoke test. 5. Integration, because the protection is a unique index. 6. Unit, with a fixed date and time zone.</details>

## Exercise 3: TDD, tax (60 min)

Each product has a tax rate: 0, 5, 18 or 40 percent. Prices *include* the tax. Write `taxOf(lines)`, which returns the tax contained for each rate. Work strictly in rounds: one test, then code.

Questions that should come up: is rounding done per line or per rate? What happens with a discount? Ask "the accountant" (decide, and write it down in the name of a test).

## Exercise 4: kill the mutants (45 min)

Change `FILE` in [mutate.mjs](code/scripts/mutate.mjs) to `src/orders/order.service.ts`. Which changes survive? For each one, decide: missing test, or superfluous code?

## Exercise 5: a flaky test (45 min)

Write a test for `waitUntil` *without* a fake clock: every 10 ms, limit 50 ms, expecting exactly six checks. Run it 100 times while the computer is busy. How often does it fail? Explain why the version with the fake clock cannot fail for this reason.

## Exercise 6: a legacy function (90 min)

```ts
export async function processOrder(id: string) {
  const o = await OrderModel.findById(id);
  if (o.status == 'new') {
    if (new Date().getHours() < 18) { o.shipDate = new Date(); } else { o.shipDate = new Date(Date.now() + 86400000); }
    if (o.total > 1000) o.discount = o.total * 0.1;
    o.status = 'processed';
    await o.save();
    await axios.post(process.env.WAREHOUSE_URL!, o);
  }
  return o;
}
```

1. Write tests that record the present behaviour, *including strange things* (*characterization tests*).
2. Separate the rules from database, time and network.
3. Test the rules. List the bugs you find, and only then repair them.

<details><summary>Some bugs</summary>

- `null` if the order does not exist.
- The hour depends on the server's time zone.
- The discount is stored, but the total does not change.
- If the warehouse does not answer, the order is already "processed" and will never be sent.
- No protection against two calls at the same time.

</details>

## Exercise 7: lint rules with a purpose (30 min)

Write a small file with an error for each rule in the table of [Lesson 12](theory-quality.md#lesson-12-eslint). Run ESLint. Then find a place in an older module of this course, or your own project, where one of them reports something real.

---

## Mini project: a safety net for a real project (6–8 h)

Take a project of yours with few tests.

1. Write five tests over HTTP for the journeys that would hurt most.
2. Add a test "user A cannot read user B's data" for *every* endpoint with an ID.
3. Set up ESLint with the three promise and `switch` rules. Repair what they find.
4. Format everything in a separate commit.
5. Add a pre-commit hook, and one command that checks everything.
6. Break five things on purpose. Do your tests notice?

**Done when** at least four of your five breaks are found, and the whole check takes less than five minutes.

[Next: best practices](best-practices.md)
