# Module 10 theory, part 1: testing

Lessons 1 to 10. [Part 2](theory-quality.md) covers ESLint, Prettier, static analysis, SonarQube and automation.

Tests are not written to prove that code is right. They are written so that you can *change* it on a Friday without fear. Judge each test by one question: **will it fail when something important breaks, and only then?**

---

## Lesson 1: What to test, and at which level

| Level | What runs | Speed | Finds |
| --- | --- | --- | --- |
| **Unit** | One function or class, no network, no database | Milliseconds | Wrong rules and edges |
| **Integration** | Several parts with a real database | Tens of milliseconds each | Wrong queries, missing indexes, wrong status codes |
| **End-to-end (E2E)** | The whole program as in production | Seconds | Wrong settings, parts that do not fit together |

```mermaid
flowchart TB
  E["E2E: 1 to 10<br/>the most important journeys"] --- I["Integration: many<br/>each endpoint, each query"] --- U["Unit: many<br/>each rule, each edge"]
```

The classic picture is a pyramid: many unit tests, few E2E tests. For a typical API, where much of the logic lives in queries, the middle is often the widest part (*testing trophy*). Do not argue about the shape. Ask instead: **what is the cheapest test that would find this bug?**

| Bug | Cheapest test that finds it |
| --- | --- |
| Discount rounded up instead of down | Unit |
| Coupon can be used twice at the same moment | Integration, real database |
| A user can read another user's order | Integration, over HTTP |
| `MONGO_URL` instead of `MONGODB_URL` in production | E2E |

**What deserves tests first?** Money, permissions, and whatever broke before. A getter deserves none.

**Interview check.** You join a project without tests, and have one week. What do you do? *(A few tests over HTTP for the most important journeys, since they protect much with little effort. Then a test for each bug before it is fixed.)*

---

## Lesson 2: Unit testing

A good unit test reads like a sentence and has three parts:

```ts
it('limits the discount', () => {
  const coupon = aCoupon({ percent: 50, maxDiscountPaise: 20_000 });           // arrange
  const price = priceCart([{ pricePaise: 1_000_000, quantity: 1 }], coupon);   // act
  expect(price.discountPaise).toBe(20_000);                                    // assert
});
```

**Rules that matter**

1. **Write expected values by hand.** `expect(total).toBe(price * quantity * 0.9)` repeats the formula, and the mistake in it.
2. **Test the edges.** Just below, exactly at, just above. Most bugs are a `>` that should be `>=`. See "free delivery" in [price.test.ts](code/test/unit/price.test.ts).
3. **Name the behaviour,** not the method: "refuses an expired coupon", not "test checkCoupon 2".
4. **Show only what matters.** A *builder* such as `aCoupon({ percent: 50 })` supplies a valid object. The reader sees the one value that counts.
5. **Test results, not the way there.** If you may rewrite the inside of a function and the tests break although the result is the same, they test too much.

**Code that is easy to test** has its rules in *pure* functions: same input, same result. Time, random numbers, network and database come from outside. Hard to test usually means badly designed.

**Properties instead of examples.** [split-discount.test.ts](code/test/unit/split-discount.test.ts) tries 2,000 random carts and checks what must *always* be true: the parts add up to the whole, and nothing is negative. This finds cases nobody thinks of. The library `fast-check` does it better, and shrinks a failing example to the smallest one.

**Interview check.** What makes a unit test bad?

---

## Lesson 3: Mocking and stubbing

Something that stands in for a real part is called a *test double*. The words are often mixed up:

| Kind | What it does | Example |
| --- | --- | --- |
| Dummy | Is only passed along | A mailer that must not be called |
| Stub | Gives fixed answers | "Every user has this address" |
| Spy | Records calls, otherwise real | How often was it called? |
| Mock | Records calls, and the test checks them | `expect(charge).toHaveBeenCalledWith(…)` |
| Fake | Works, but more simply | A repository with a `Map` |

Run [02-test-doubles.test.ts](code/examples/02-test-doubles.test.ts) to see each of them. It needs no packages.

**What should you replace?**

| Replace | Keep real |
| --- | --- |
| Payment, email, SMS: other companies | Your own classes |
| Time and random numbers | Validation and error handling |
| Things that rarely happen: "disk full" | The database, in integration tests |

**The danger of mocks.** They return what you *believe* the real part returns. If you are wrong, the test is green and production is red. So:

- **Check calls only when the call is the result.** "The card was charged once with ₹540" is a result. "`findById` was called" is an internal detail.
- **Prefer fakes with a contract test.** [orders.contract.test.ts](code/test/integration/orders.contract.test.ts) runs the same checks against the fake *and* MongoDB. Only then can unit tests rely on the fake.
- **Pass doubles in** (dependency injection, Module 6). `vi.mock('../db.ts')` replaces whole modules by file path. It works, but ties the test to your folder structure.

**A mock that checks nothing.** Look at "stores the order before charging" in [order.service.test.ts](code/test/unit/order.service.test.ts). The check sits *inside* the mock. If the mock were never called, the test would be green without checking anything. So it also counts the calls.

**Time.** `vi.useFakeTimers()` replaces the clock: a minute passes in milliseconds. Use `advanceTimersByTimeAsync`, because promises also need a chance to run ([wait-until.test.ts](code/test/unit/wait-until.test.ts)).

**Interview check.** When is a mock the wrong choice?

---

## Lesson 4: Vitest

**Vitest** is a fast test runner that understands TypeScript and ES modules without configuration. It is a good default for new projects.

```bash
npm test                  # everything, once
npm run test:watch        # unit tests, again after each change
npx vitest run -t coupon  # only tests with "coupon" in the name
```

| Function | Use |
| --- | --- |
| `describe`, `it`, `it.each` | Structure; one test for many values |
| `beforeEach`, `afterEach` | Fresh state for each test |
| `beforeAll`, `afterAll` | Expensive things, such as a database server |
| `expect(x).toBe` | Same value or same object |
| `.toEqual`, `.toStrictEqual` | Same content; the second also notices `undefined` fields |
| `.toMatchObject` | At least these fields |
| `await expect(p).rejects.toMatchObject(…)` | A promise must fail, and how |
| `vi.fn`, `vi.spyOn`, `vi.useFakeTimers` | Doubles and time |

[vitest.config.ts](code/vitest.config.ts) defines three *projects*, so that fast and slow tests can be started separately with their own time limits.

**A classic mistake:** `expect(promise).rejects…` *without* `await`. The test ends before the check. ESLint finds it with `no-floating-promises` ([part 2](theory-quality.md#lesson-12-eslint)).

**Snapshots** store an output and compare it later. They are useful for small, stable texts. Large ones are updated without reading, and then check nothing.

**Node's own runner** (`node --test`) needs no packages. Modules 1 to 9 use it. Choose it for libraries and small services. Vitest offers more: better messages, watch mode, projects, UI.

**Interview check.** What is the difference between `toBe` and `toEqual`?

---

## Lesson 5: Jest

**Jest** is older and the most widespread. You will meet it in existing projects, in NestJS, and in React Native. Nearly everything from Lesson 4 is the same; `jest.fn()` replaces `vi.fn()`.

| | Vitest | Jest |
| --- | --- | --- |
| TypeScript | Built in | Through `@swc/jest`, `ts-jest` or Babel |
| ES modules | Built in | Still experimental; needs a Node.js flag |
| `describe`, `it`, `expect` | Imported, or global on request | Global |
| Module mocks | `vi.mock` | `jest.mock` |
| Good for | New projects, Vite | Existing projects |

A minimal setup, **not run in this module**:

```js
// jest.config.cjs
module.exports = {
  testEnvironment: 'node',
  transform: { '^.+\\.ts$': ['@swc/jest', { jsc: { target: 'es2022' }, module: { type: 'commonjs' } }] },
  restoreMocks: true,
};
```

`@swc/jest` does not check types, and Vitest does not either. Run `tsc --noEmit` separately.

**Moving from Jest to Vitest** is usually quick: replace `jest.` with `vi.`, import the functions or set `globals: true`, and check module mocks by hand, because they behave differently for default exports.

**Interview check.** `jest.mock` is written below the imports, and works anyway. Why? *(It is moved to the top of the file before running: "hoisting". So it cannot use variables defined in the test file, with few exceptions.)*

---

## Lesson 6: Database testing

**Use the real database.** A mocked `collection.find()` proves only that you called a function. Wrong operators, missing indexes, and two requests at the same moment can only be found by MongoDB itself.

| Option | Advantage | Disadvantage |
| --- | --- | --- |
| `mongodb-memory-server` | No installation, about a second to start | Downloads a program the first time |
| Docker, *Testcontainers* | Exactly the production version; also Redis and others | Needs Docker, slower |
| Shared test database | – | Tests disturb each other. Avoid |

**Isolation.** Each test must start with known data, independent of all others:

- a **new database** for each test (used here: [mongo.ts](code/test/support/mongo.ts)), or
- deleting everything in `beforeEach`, or
- a transaction that is rolled back afterwards, common with SQL.

One database *server* for each file, one *database* for each test: that is fast and safe, even when files run in parallel.

**Create the indexes in tests, with the same function as in production.** In our contract test, "a coupon can be used once" depends entirely on a unique index.

**Test simultaneous requests on purpose:** `Promise.all` with ten calls, and exactly one may win.

**Interview check.** Why is an in-memory fake not enough for repository tests?

---

## Lesson 7: API testing with Supertest

[Supertest](https://github.com/forwardemail/supertest) starts your Express app on a free port and sends real HTTP requests:

```ts
const created = await request(app).post('/orders').auth(token, { type: 'bearer' }).send(body);
expect(created.status).toBe(201);
```

This needs `createApp()` to return the app *without* calling `listen`, as in all our modules.

These tests cover routing, validation, login, permissions, status codes and queries in one go. For an API, they give the most safety per line.

**A checklist for each endpoint** ([api.test.ts](code/test/integration/api.test.ts))

- [ ] The normal case, including important headers
- [ ] No token, expired token, token signed with another secret: 401
- [ ] **Another user's data: 404 or 403.** The most valuable test of all
- [ ] Invalid input, unknown fields: 400
- [ ] Each business error and its status
- [ ] Unexpected error: 500 without internal details

**What is replaced?** Only the payment provider, and time. Everything else is real.

**Contracts between services.** If another team uses your API, its tests should tell you when you break something. *Consumer-driven contracts* (Pact), or checking real answers against the OpenAPI document, do that.

**Interview check.** Which tests would you write for `DELETE /orders/:id`?

---

## Lesson 8: End-to-end testing

[checkout.test.ts](code/test/e2e/checkout.test.ts) starts `server.ts` as its own process, with real environment variables, and buys a keyboard. No other test would notice a misspelled variable, or an index that is missing at startup.

**With a browser**, for the complete product, use [Playwright](https://playwright.dev/). This sketch was not run:

```ts
test('a customer buys a keyboard', async ({ page }) => {
  await page.goto('/products/kb');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'Checkout' }).click();
  await expect(page.getByText('Thank you for your order')).toBeVisible();   // waits by itself
});
```

**Rules for E2E**

- Only journeys that cost money if they break: sign-up, login, buying, paying. Five to ten tests.
- Find elements as users do: by role and text, not by CSS class.
- Create the data you need through the API, and use new users each time.
- Never wait for a fixed time.
- Save a recording (*trace*) for failures.

**After a deployment**, a *smoke test* checks the real environment: does `/health` answer, can a test user log in?

**Interview check.** Your E2E suite takes 50 minutes and fails randomly in one run out of five. What do you do?

---

## Lesson 9: Test-driven development

**In simple terms.** Write the test first. It fails. Write just enough code. Tidy up. Repeat, in steps of minutes.

```mermaid
flowchart LR
  R[Red: a failing test] --> G[Green: simplest code] --> F[Refactor: tidy up] --> R
```

**Example: checking a new password.** Each row is one round:

| Test | Simplest code |
| --- | --- |
| 11 characters → `TOO_SHORT` | `return 'TOO_SHORT'` |
| 12 characters → `null` | `if (password.length < 12) …` |
| 11 emojis → `TOO_SHORT` | Fails: `'😀'.length` is 2. Count with `[...password]` |
| `PassWord1234` → `TOO_COMMON` | A list, and lower case |
| `Asha-loves-tea` for asha@… → refused | Compare with the name from the email |
| `al@…` and "correct horse **al**" → `null` | Fails: short names appear everywhere. Only from 4 characters |

The third and the last row are the reason for this method: thinking about *tests* leads to questions that nobody asked while thinking about *code*. The result is in [04-tdd-password.test.ts](code/examples/04-tdd-password.test.ts). Delete the function and build it again yourself:

```bash
node --test --watch examples/04-tdd-password.test.ts
```

**Why must the test fail first?** Otherwise you do not know whether it can fail at all.

**When is it worth it?** Rules with many cases: prices, permissions, parsers, state changes. And **always for bugs:** first a test that shows the bug, then the repair. **When not?** While exploring, for layout, and for simple wiring.

**Interview check.** What do you do with TDD if you do not yet know what the solution looks like? *(Explore without tests, throw it away, then build it with tests.)*

---

## Lesson 10: Coverage, and what it does not tell you

Coverage measures which lines *ran* during the tests, not which were *checked*. [01-coverage-trap.test.ts](code/examples/01-coverage-trap.test.ts) contains a bug, and a test without any real expectation:

```text
file      | line % | branch % | funcs %
all files | 100.00 |   100.00 |  100.00
```

**How to use it**

- Look for what is *missing*. An uncovered `catch` block is useful information.
- Watch branches more than lines.
- Do not aim at 100% everywhere. Otherwise people write tests like the one above. We require 90% in general and 100% for prices ([vitest.config.ts](code/vitest.config.ts)).
- Ask for good coverage of *new* code. Old code improves over time.

**Mutation testing asks the better question:** if I damage the code, does a test fail? [mutate.mjs](code/scripts/mutate.mjs) changes one operator at a time in `price.ts`. The first run, with 100% coverage and 2,000 random carts, gave:

```text
16 found by the tests, 2 not found
```

- The first survivor was a **missing test**: no example in which the larger share had lost less by rounding. It exists now.
- The second was **unnecessary code**: a tie-breaker in a sort, although JavaScript's sort keeps the order of equal elements. It was deleted.

That is the typical result. Each survivor means a missing test or superfluous code. Now:

```text
17 found by the tests, 0 not found
```

Use [Stryker](https://stryker-mutator.io/) for real projects, and only for important code, since it is slow.

**Interview check.** Your manager demands 100% coverage. What do you answer?

[Next: part 2](theory-quality.md)
