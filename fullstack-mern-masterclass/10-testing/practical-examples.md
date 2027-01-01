# Module 10: practical examples

## Examples without installation

Run from the `code` folder:

| Command | Shows |
| --- | --- |
| `node --test --experimental-test-coverage examples/01-coverage-trap.test.ts` | 100% coverage, and a bug |
| `node --test examples/02-test-doubles.test.ts` | Dummy, stub, mock, fake |
| `node --test examples/03-flaky.test.ts` | Three causes of flaky tests, and their cures |
| `node --test --watch examples/04-tdd-password.test.ts` | The result of test-driven work |

In the first file, remove the `skip` option and run it again. One real expectation finds the bug that 100% coverage did not.

## The application under test

A small order service: prices, coupons, payment, cancelling within 30 minutes.

```text
src/
├── pricing/price.ts          pure rules
├── orders/order.ts           types, errors, and what the service needs
├── orders/order.service.ts   the steps
├── orders/mongo-orders.ts    MongoDB
├── app.ts                    HTTP
└── server.ts                 the real start file
test/
├── unit/                     26 tests: no network, no database
├── integration/              13 tests: real MongoDB, real HTTP
├── e2e/                      1 test: the real process
└── support/                  builders, fakes, database, tokens
```

## One rule, three levels

"A coupon can be used once per customer" is tested three times, each time with a different question:

| Level | Question | Finds |
| --- | --- | --- |
| [order.service.test.ts](code/test/unit/order.service.test.ts) | Does the service refuse the second use, and give the coupon back if the payment fails? | Wrong steps |
| [orders.contract.test.ts](code/test/integration/orders.contract.test.ts) | Does it hold with ten requests at once? | Missing unique index |
| [api.test.ts](code/test/integration/api.test.ts) | Does a discount reach the customer's answer? | Wrong connection of the parts |

This is not repetition. Remove the index in `createIndexes`, and only the second one fails.

## Reading guide

1. [price.ts](code/src/pricing/price.ts) and [price.test.ts](code/test/unit/price.test.ts). Look for the three values around each limit.
2. [builders.ts](code/test/support/builders.ts) and [fakes.ts](code/test/support/fakes.ts). Why does the fake copy objects with `structuredClone`?
3. [order.service.test.ts](code/test/unit/order.service.test.ts). What is checked about the payment, and why only that?
4. [api.test.ts](code/test/integration/api.test.ts). Find the test that protects one customer from another.
5. [checkout.test.ts](code/test/e2e/checkout.test.ts). What does it see that the others cannot?

<details><summary>Answer to 2</summary>Without the copy, a test that changes the returned object would change the stored one as well. A database does not behave like that, so tests could be green for the wrong reason.</details>

## Checking the tests

```bash
npm run test:mutants
```

The script changes one operator at a time in a *copy* of `price.ts`, and starts the unit tests each time. Try it after removing one line from `price.test.ts`.

[Next: exercises](exercises.md)
