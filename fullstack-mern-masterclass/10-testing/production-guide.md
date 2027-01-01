# Module 10: production guide

## A strategy on one page

Write it down for your team. An example for the order service:

| Question | Decision |
| --- | --- |
| Before merging | Format, lint, types, unit, integration; 10 minutes at most |
| Before production | E2E in the test environment |
| After production | Smoke test, then watch the error rate |
| Coverage | 85% of new code; prices and payments 100% of branches |
| A bug | First a failing test |
| A flaky test | Isolated the same day, with an owner |
| Who tests? | Whoever writes the code. Testers explore, they do not check what a machine can |

## Testing in production

No test environment is like production: other data, other amounts, other users. So the last tests happen there, *in a controlled way*:

- **Feature flags:** the code is deployed, but only switched on for your team.
- **Canary:** first 5% of the traffic, compared with the rest (Module 13).
- **Synthetic checks:** a robot buys a test product every five minutes.
- **Shadow traffic:** the new version receives copies of real requests, and its answers are only compared.

## Test data

- Never copy production data with real people into a test environment. Create artificial data, or remove everything personal.
- Use addresses such as `test@example.com`, and providers' test modes. Real customers have received "Test test 123" before.
- Mark test orders, so that they do not appear in reports.

## Load tests

Correct is not the same as fast enough. With [k6](https://k6.io/), before large campaigns:

1. Define the goal: 200 requests per second, 95% below 300 ms.
2. Use realistic data and mixed requests.
3. Rise slowly, and find the point at which it breaks.
4. Look at the database and the event loop while it runs.

Never test a system of others, and announce tests of your own.

## Keeping the pipeline fast

| Problem | Solution |
| --- | --- |
| Everything in a row | Parallel jobs |
| Packages installed each time | Cache with the lock file as the key |
| Slow database start | One server per file, not per test |
| E2E for every detail | Move to integration tests |
| The suite is simply large | Split by duration over several machines |

## Incident example: 412 green tests

**Report.** After a deployment, customers can see the invoices of others if they change the number in the address.

**Evidence.** All 412 tests were green, and coverage was 94%. The endpoint had five tests.

**Cause.** A developer replaced `findOne({ _id, userId })` with `findById(_id)` while tidying up. The five tests used *one* user, and a mocked model: `findById: vi.fn().mockResolvedValue(invoice)`. The mock returned the invoice to anybody. In the review, the change looked like a simplification.

**Contain.** Return to the previous version. Determine from the logs who opened invoices of others: 31 cases. Inform legal and the customers.

**Prevent**

1. Every endpoint with an ID gets a test with a *second user*.
2. These tests use a real database.
3. A list of all routes in a test: if a new route has no permission test, the build fails.
4. Coverage no longer appears as a goal in the team's reports.

**Lesson.** The line was covered. The question "who may see this?" was not asked by any test. Coverage counts lines, not questions.

## Readiness checklist

- [ ] One command checks everything, locally and in the pipeline
- [ ] The main branch is protected: no merge with red checks
- [ ] Every endpoint with an ID: tested with a foreign user
- [ ] Integration tests run against the same major version of the database as production
- [ ] No known flaky tests without an owner
- [ ] No real personal data in test environments
- [ ] Smoke test after each deployment
- [ ] Load test before large events

[Next: interview questions](interview-questions.md)
