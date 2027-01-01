# Module 10: Testing and Code Quality

> **Status: written, with limits.** The examples run with plain Node.js 24. All course tests were run and pass, but through a small stand-in for Vitest, because the packages of this module were not installed. **Not run:** Vitest itself, its coverage report, ESLint, Prettier, Husky, Jest, Playwright and SonarQube. Their configuration follows the official documentation.

- **Phase:** 4 (Quality, security and packaging)
- **Estimated time:** 25 hours
- **Prerequisites:** Modules 3 to 5

You have seen tests in every module. Now they become the subject: which tests are worth writing, which only look useful, and how a team keeps its code healthy without arguing about semicolons. In interviews, "how do you test this?" follows almost every design question.

## Outcomes

1. Choose the cheapest test that would find a given bug.
2. Use fakes, stubs and mocks without testing your own assumptions.
3. Test an API with a real database, including simultaneous requests.
4. Work test-driven where it pays.
5. Read coverage correctly, and check the tests themselves.
6. Set up ESLint, Prettier, static analysis and hooks for a team.

## Lessons

| # | Lesson | Code |
| --- | --- | --- |
| 1 | [What to test, and at which level](theory.md#lesson-1-what-to-test-and-at-which-level) | [test/](code/test/) |
| 2 | [Unit testing](theory.md#lesson-2-unit-testing) | [price.test.ts](code/test/unit/price.test.ts) |
| 3 | [Mocking and stubbing](theory.md#lesson-3-mocking-and-stubbing) | [order.service.test.ts](code/test/unit/order.service.test.ts) |
| 4 | [Vitest](theory.md#lesson-4-vitest) | [vitest.config.ts](code/vitest.config.ts) |
| 5 | [Jest](theory.md#lesson-5-jest) | – |
| 6 | [Database testing](theory.md#lesson-6-database-testing) | [orders.contract.test.ts](code/test/integration/orders.contract.test.ts) |
| 7 | [API testing with Supertest](theory.md#lesson-7-api-testing-with-supertest) | [api.test.ts](code/test/integration/api.test.ts) |
| 8 | [End-to-end testing](theory.md#lesson-8-end-to-end-testing) | [checkout.test.ts](code/test/e2e/checkout.test.ts) |
| 9 | [Test-driven development](theory.md#lesson-9-test-driven-development) | [04-tdd-password.test.ts](code/examples/04-tdd-password.test.ts) |
| 10 | [Coverage, and what it does not tell you](theory.md#lesson-10-coverage-and-what-it-does-not-tell-you) | [mutate.mjs](code/scripts/mutate.mjs) |
| 11 | [What is good code?](theory-quality.md#lesson-11-what-is-good-code) | – |
| 12 | [ESLint](theory-quality.md#lesson-12-eslint) | [eslint.config.mjs](code/eslint.config.mjs) |
| 13 | [Prettier](theory-quality.md#lesson-13-prettier) | [.prettierrc.json](code/.prettierrc.json) |
| 14 | [Static analysis and SonarQube](theory-quality.md#lesson-14-static-analysis-and-sonarqube) | [sonar-project.properties](code/sonar-project.properties) |
| 15 | [Automation](theory-quality.md#lesson-15-automation) | [package.json](code/package.json) |

Then: [practical examples](practical-examples.md) → [exercises](exercises.md) → [best practices](best-practices.md) → [production guide](production-guide.md) → [interview questions](interview-questions.md)

## Setup

**Without installing anything,** the four examples run immediately:

```bash
cd code
node --test "examples/*.test.ts"
```

For the rest, install the packages:

```bash
npm install
npm run format      # once: brings all files into Prettier's form
npm test
npm run check       # everything that a pipeline would check
```

Because ESLint and Prettier were not run here, `npm run lint` may report a few things at the first start. Repairing them is a good first exercise.

If npm reports the wrong Node.js version, see [Troubleshooting](../01-javascript-typescript/README.md#troubleshooting).

## Further reading

- [Vitest guide](https://vitest.dev/guide/)
- [typescript-eslint: rules](https://typescript-eslint.io/rules/)
- [Martin Fowler: The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html)
- [Google: how to do a code review](https://google.github.io/eng-practices/review/reviewer/)
- [Node.js test runner](https://nodejs.org/api/test.html)

## Before Module 11

You are ready when you can look at any test and say which bug it would find. Module 11 (security) uses the same skill: you will write tests that attack.

[Previous: Module 9](../09-advanced-backend/README.md) · [Next: Module 11](../11-security/README.md) · [Roadmap](../ROADMAP.md)
