# Module 10: best practices

## Rules

| Do | Avoid | Because |
| --- | --- | --- |
| Test behaviour | Test internal calls | Tidying up should not break tests |
| Expected values by hand | Repeat the formula | The bug is in both |
| Real database in integration tests | Mocked queries | Indexes, operators, races |
| Fakes with a contract test | Fakes you simply trust | They differ sooner or later |
| New data for each test | Shared data | Order and parallel runs |
| Pass in time and IDs | `new Date()` inside rules | Fails at midnight |
| Wait for an event | `sleep(500)` | Slow *and* flaky |
| See a test fail once | Trust a green one | It may check nothing |
| A test for every bug, first | Repair and hope | It comes back |
| Gate on new code | 100% everywhere | Useless tests |
| Tools for form | People for form | Reviews should discuss meaning |

## Common mistakes

- Missing `await` before `expect(…).rejects`.
- `try/catch` in a test, without `expect.assertions` or `rejects`.
- Only the normal case; no refusals.
- Snapshots of complete answers.
- Retrying flaky tests automatically.
- A pre-commit hook that runs all tests.
- `eslint-disable` without a reason.
- Updating TypeScript without checking which tools support it.

## Essential, useful, optional

| Level | Items |
| --- | --- |
| Essential | Tests over HTTP with a real database, permission tests, unit tests for rules, TypeScript strict, ESLint with promise rules, Prettier, everything in the pipeline |
| Useful | Coverage of new code, property tests, E2E for the main journeys, hooks |
| Depends | SonarQube, contract tests between services, mutation tests |
| Rarely needed | 100% coverage, testing private methods |

## Review checklist for tests

- [ ] Which bug would this test find?
- [ ] Have you seen it fail?
- [ ] Does it run alone, and in any order?
- [ ] Are the edges included: empty, limit, limit + 1, twice, at the same time?
- [ ] Is there a test for somebody who may *not*?
- [ ] Would it survive a rewrite of the inside?

[Next: production guide](production-guide.md)
