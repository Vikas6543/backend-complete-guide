# Module 10: interview questions

Interviewers do not want to hear "we had 90% coverage". They want to know how you decide, and whether your tests have ever found something.

## Beginner

<details><summary>1. Unit, integration, end-to-end: what is the difference?</summary>

Unit: one function without network or database, very fast. Integration: several parts together, usually with a real database. End-to-end: the whole running system, slow but closest to reality. Each finds other bugs.
</details>

<details><summary>2. What is the structure of a good test?</summary>

Arrange, act, assert: prepare, do one thing, check the result. The name describes the behaviour. It runs alone and in any order.
</details>

<details><summary>3. What is a mock?</summary>

A stand-in that records how it was called, so the test can check it. A stub only gives fixed answers. A fake works, but in a simpler way, for example in memory.
</details>

<details><summary>4. What does code coverage measure?</summary>

Which lines and branches ran during the tests. It does not say whether the results were checked. It is useful for finding code without tests, and useless as proof of quality.
</details>

<details><summary>5. ESLint or Prettier?</summary>

Both. Prettier decides the form. ESLint finds probable mistakes, such as a forgotten <code>await</code>. The package <code>eslint-config-prettier</code> prevents conflicts.
</details>

## Intermediate

<details><summary>6. What do you mock, and what not?</summary>

I replace what belongs to others (payment, email), time and chance. I keep my own code and, in integration tests, the database. Too many mocks test only my own assumptions.
</details>

<details><summary>7. How do you test an Express API?</summary>

<code>createApp</code> returns the app without listening. Supertest sends real requests, against a real temporary database. For each endpoint: success, no login, foreign user, invalid input, business errors, and unexpected errors without internal details.
</details>

<details><summary>8. How do you keep tests with a database independent?</summary>

A new database for each test, or cleaning before each one, or a transaction that is rolled back. Never rely on data from another test. Create the same indexes as in production.
</details>

<details><summary>9. Explain TDD. Do you use it?</summary>

Failing test, simplest code, tidy up. I use it for rules with many cases, and always for bugs. While exploring or for simple wiring, I write tests afterwards. An honest answer is better than "always".
</details>

<details><summary>10. Vitest or Jest?</summary>

Almost the same API. Vitest understands TypeScript and ES modules without configuration and starts quickly, so I use it for new projects. Jest is fine in existing ones; a change needs a reason.
</details>

<details><summary>11. How do you test code that depends on time?</summary>

I pass the time in, so rules receive a date. For timers I use a fake clock and advance it. Tests never wait for real time and never depend on today's date or time zone.
</details>

## Advanced

<details><summary>12. How do you know whether your tests are any good?</summary>

I break the code on purpose, or automatically with mutation testing. A change that no test notices is a missing test or superfluous code. In addition: how many bugs reached production, and would a test at a reasonable price have found them?
</details>

<details><summary>13. What is a contract test?</summary>

The same checks against two sides of an interface. Between a fake and the real repository, it proves that the fake behaves the same. Between services, the consumer describes what it needs, and the provider checks this in its own pipeline.
</details>

<details><summary>14. How do you test for race conditions?</summary>

With many parallel requests against a real database, and a check that exactly one wins. That only shows likely cases, so for known dangers I force the order: a double that waits at the critical point until the other one has finished.
</details>

<details><summary>15. What is property-based testing?</summary>

Instead of examples, I describe what is always true, such as "the parts add up to the whole", and the tool tries thousands of random inputs. Good for calculations, parsers, and functions with a reverse. The starting value must be fixed or printed, so that a failure can be repeated.
</details>

<details><summary>16. What does a quality gate do?</summary>

It blocks a merge if <em>new</em> code breaks defined rules: bugs, coverage, duplicates, security. By looking only at new code, old projects can improve step by step. It does not replace a review, because it does not know the purpose.
</details>

## Scenario

<details><summary>17. A project without tests, and the customer wants new features quickly.</summary>

No stop for tests. I secure the most important journeys with a few tests over HTTP. Then: every bug and every changed part gets tests. So they grow where changes happen. After some weeks I show which bugs they have found.
</details>

<details><summary>18. The pipeline takes 45 minutes.</summary>

Measure the steps. Cache packages, run jobs in parallel, fast checks first. Find the slowest tests and move them to a cheaper level. Run the long E2E suite before the release instead of for each change. Goal: ten minutes.
</details>

<details><summary>19. A colleague writes tests only to reach the coverage limit.</summary>

I show in a review, on an example, that a deliberate mistake is not found. I ask "which bug would this find?". And I question the limit: if it produces such tests, it is the wrong goal. Gate on new code, and test what is important.
</details>

## Debugging

<details><summary>20. A test is green locally and red in the pipeline.</summary>

Differences: time zone, order, parallel runs, slower machine, environment variables, file names with upper and lower case, Node.js version. I run it with the same settings in a container, and in random order. Often it is time or shared state.
</details>

<details><summary>21. A test fails in one run out of fifty.</summary>

Repeat it hundreds of times under load, to reproduce it. Suspects: fixed waiting times, shared data, a missing <code>await</code>, dependence on the order of results. Consider that the test may be right and has found a real race.
</details>

<details><summary>22. All tests are green, but the feature does not work.</summary>

Where is the gap? Too many mocks, no test for the connection of the parts, or a test that checks nothing. First I write a test that is red, at the level where the error is visible. Then I ask why it was missing.
</details>

## Coding

| Task | Look for |
| --- | --- |
| Test `priceCart` | Edges, rounding, expected values by hand ([price.test.ts](code/test/unit/price.test.ts)) |
| Write a simple `vi.fn()` | Records arguments, adjustable result |
| Make a function with `new Date()` testable | Pass the time in |
| Test that a user may use a coupon once | Parallel requests, real index ([orders.contract.test.ts](code/test/integration/orders.contract.test.ts)) |
| Wait for a condition in a test | Time limit, clear message ([03-flaky.test.ts](code/examples/03-flaky.test.ts)) |

## Architecture

<details><summary>23. Design the test strategy for a payment service.</summary>

Unit tests for amounts and allowed changes of state, with full branch coverage. Integration tests with a real database: repeated webhooks, parallel requests, signatures. The provider is a stand-in that can fail: lost answers, errors, delays. A few runs against the provider's test mode each night. E2E for one purchase. In production, a small synthetic purchase and alerts on the success rate.
</details>

<details><summary>24. How do you test twelve microservices together?</summary>

Mostly not together. Each service is tested alone, with stand-ins for its neighbours, and contract tests ensure that the stand-ins are right. A handful of journeys run in a shared environment. Beyond that: canary releases and monitoring. A large common E2E suite becomes slow and flaky, and blocks all teams.
</details>

<details><summary>25. How do you introduce quality standards in five teams?</summary>

Start with what hurts: show bugs that a rule would have prevented. A shared configuration as a package, automatic formatting, checks in the pipeline template. First as warnings, then as a gate for new code. Each team names someone who helps decide. Few rules, and a way to change them.
</details>

[Back to the module](README.md) · [Next: Module 11](../11-security/README.md)
