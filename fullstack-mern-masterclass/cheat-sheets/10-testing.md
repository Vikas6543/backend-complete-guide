# Cheat sheet: Module 10

**One question for each test: which bug would it find?**

| Level | For |
| --- | --- |
| Unit | Rules, edges, calculations |
| Integration | Endpoints, queries, permissions, simultaneous requests |
| E2E | A few journeys, settings |

**Structure:** arrange · act · assert. Edges: limit − 1, limit, limit + 1, empty, twice, at once.

| Double | Does |
| --- | --- |
| Stub | Fixed answers |
| Mock | Records calls, test checks them |
| Fake | Works, simpler; needs a contract test |

Replace: other companies, time, chance. Keep: own code, database.

**Each endpoint:** success · 401 · **foreign user** · 400 · business errors · 500 without details.

**Vitest:** `it.each` · `await expect(p).rejects.toMatchObject()` · `vi.fn()` · `vi.useFakeTimers()` + `advanceTimersByTimeAsync` · `--project unit` · `-t name`.

**No packages:** `node --test "examples/*.test.ts"`.

**TDD:** red → green → refactor. For bugs: always the test first.

**Coverage** shows what ran, not what was checked. Break the code: does a test fail?

**Flaky:** time · shared state · fixed waiting. Repair or delete, do not retry.

**ESLint, most valuable:** `no-floating-promises` · `no-misused-promises` · `switch-exhaustiveness-check`.

**Order:** Prettier → ESLint → `tsc` → tests → SonarQube → people.

**Check before updating TypeScript:** `npm view typescript-eslint peerDependencies`.
