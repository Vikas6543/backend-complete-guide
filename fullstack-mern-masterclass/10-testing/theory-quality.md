# Module 10 theory, part 2: code quality

Lessons 11 to 15. [Part 1](theory.md) covers testing.

---

## Lesson 11: What is good code?

Code is read far more often than it is written. **Good code is easy to change correctly.** Everything else follows from that.

| Sign of trouble | What to do |
| --- | --- |
| A function needs a scroll bar | Extract steps with good names |
| Many levels of `if` | Return early |
| `process(data, true, false)` | An object with names |
| Comment explains *what* happens | Better names. Comments explain *why* |
| Same rule in three places | One place. But two *similar* lines are no reason yet |
| `any`, `as`, `!` | Narrow the type (Module 1) |
| "Do not touch this" | Tests first, then tidy up |

**Who checks what?** People should not spend time on what a tool can do:

```mermaid
flowchart LR
  P["Prettier<br/>form"] --> E["ESLint<br/>risky patterns"] --> T["TypeScript<br/>types"] --> U["Tests<br/>behaviour"] --> S["SonarQube<br/>trends, duplicates"] --> R["Review by people<br/>design, meaning"]
```

**Code review**

- Small changes. 200 lines are read, 2,000 are approved.
- First the questions that no tool asks: is this the right solution? What if it fails? Who may do this? How do we undo it?
- Comment on the code, not on the person. Say whether something is necessary or a suggestion.
- Do not discuss spaces. That is Prettier's job.

**Technical debt** is a decision: faster today, more expensive tomorrow. That is fine if it is *written down* with a reason. Repay it where you work often, not where it is merely ugly.

**Interview check.** How do you review a pull request with 1,500 changed lines? *(Ask to split it. If that is impossible: first description and tests, then the most risky files, not in alphabetical order.)*

---

## Lesson 12: ESLint

**ESLint** finds patterns that are allowed but probably wrong. Together with `typescript-eslint`, it also knows the types. For a backend these rules are worth the most ([eslint.config.mjs](code/eslint.config.mjs)):

| Rule | Finds |
| --- | --- |
| `no-floating-promises` | `sendEmail(user)` without `await`: errors disappear, or stop the process |
| `no-misused-promises` | `if (isAllowed(user))`, where the function returns a promise: **always true** |
| `switch-exhaustiveness-check` | A new order status that nobody handles |
| `no-explicit-any` | Places without type checking |
| `eqeqeq` | `==` |
| `complexity` | Functions with too many paths (as a warning) |

The second row is a real security hole. TypeScript reports it only in some cases, and a test with an allowed user stays green.

**Rules with types are slower,** because ESLint has to load the whole project. They are still worth it.

**A version trap.** When this module was written, TypeScript 7 was current, but `typescript-eslint` supported only versions below 6.1, and `ts-jest` only versions below 7. With the newest versions of everything, `npm install` would have refused. So this module's [package.json](code/package.json) uses TypeScript 6.0. Before updating a central tool, check what depends on it: `npm view typescript-eslint peerDependencies`.

**Introducing it into an old project**

1. Start with the recommended rules. Switch off what gives hundreds of messages.
2. Fail on new problems, `--max-warnings` with the present number, and lower it over time.
3. One rule per pull request.
4. Each `eslint-disable` needs a reason: `// eslint-disable-next-line no-console -- start message`.

**Interview check.** Which lint rule has the most value in a Node.js backend, and why?

---

## Lesson 13: Prettier

**Prettier** rewrites code in one fixed form. Its value is not beauty. Nobody discusses style any more, and changes in Git show only real changes.

- Few options, and decide once: [.prettierrc.json](code/.prettierrc.json).
- **Prettier for form, ESLint for mistakes.** `eslint-config-prettier` comes last in the ESLint configuration and switches off rules that would conflict.
- Format on save in the editor, and check in the pipeline with `prettier --check .`
- Format an old project in *one* separate commit, and put its ID into `.git-blame-ignore-revs`. Then `git blame` skips it.

**Biome** is a fast alternative that combines formatter and linter in one tool. Its rules with type information are more limited.

**Interview check.** ESLint and Prettier contradict each other. What is wrong?

---

## Lesson 14: Static analysis and SonarQube

*Static* means: the code is examined without running it. ESLint and TypeScript belong here too. Others look for other things:

| Kind | Finds | Tools |
| --- | --- | --- |
| Types | Wrong use | `tsc --noEmit` |
| Lint | Risky patterns | ESLint |
| Security (*SAST*) | Injection, secrets in code | CodeQL, Semgrep, SonarQube |
| Dependencies (*SCA*) | Known security holes | `npm audit`, Dependabot |
| Unused code | Files, exports, packages | Knip |
| Overview | Trends, duplicates, coverage | SonarQube |

**SonarQube** collects such results for a whole company and shows their development. SonarQube Cloud is the hosted version. Its most useful idea is the **quality gate** for *new* code. Typical conditions:

- no new bugs or security problems
- at least 80% coverage of new lines
- at most 3% duplicated lines

An old project with 4,000 messages does not have to repair them all. It only must not become worse, and every changed file becomes a little better.

[sonar-project.properties](code/sonar-project.properties) is a start. The coverage comes from the `lcov` file that Vitest writes. This was not run here, since it needs a server or an account.

**False alarms are normal.** Mark them with a reason. If a rule is wrong most of the time, switch it off. A tool whose messages are ignored is useless.

**Interview check.** What can SonarQube not find? *(Wrong rules, missing permission checks, and poor design. It does not know what the program is supposed to do.)*

---

## Lesson 15: Automation

Rules that depend on memory are forgotten. Check early, and repeat where nobody can skip it:

| When | What | Limit |
| --- | --- | --- |
| While typing | Editor: types, lint, format on save | Immediately |
| Before the commit | Only changed files: format, lint | A few seconds |
| Pull request | Everything: format, lint, types, all tests, coverage | 10 minutes |
| After deployment | Smoke test | 1 minute |
| Every night | Mutation tests, long E2E, dependency check | – |

**Git hooks** with [Husky](https://typicode.github.io/husky/) and `lint-staged`:

```bash
npx husky init
echo "npx lint-staged" > .husky/pre-commit
```

Keep it quick. Nobody likes to wait a minute for each commit, and then everyone uses `--no-verify`. A hook is a convenience. The *pipeline* is the rule, because it cannot be skipped. Module 13 builds it.

**Order in the pipeline:** the fastest check first. A missing semicolon should not be reported after ten minutes of E2E tests. Independent steps run in parallel.

**Fast tests remain useful tests.** When the suite becomes slow: find the slowest tests, move checks to a cheaper level, and run files in parallel. Do not delete by feeling.

**Flaky tests** sometimes fail without a change. They are dangerous, because people learn to ignore red. The three usual causes, each with its cure, are in [03-flaky.test.ts](code/examples/03-flaky.test.ts): time, shared state, and waiting for a fixed time. Rule: isolate it the same day, repair it within a week, or delete it. Retrying automatically hides real bugs, such as races.

**Interview check.** "Just run it again, then it is green." What is your answer?

[Next: practical examples](practical-examples.md)
