import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // A mock that survives into the next test is a common cause of flaky tests.
    restoreMocks: true,
    projects: [
      { test: { name: 'unit', include: ['test/unit/**/*.test.ts'], testTimeout: 1_000 } },
      { test: { name: 'integration', include: ['test/integration/**/*.test.ts'], testTimeout: 10_000, hookTimeout: 60_000 } },
      { test: { name: 'e2e', include: ['test/e2e/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 90_000 } },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'], // also files that no test loads
      exclude: ['src/server.ts'], // started as its own process by the end-to-end test
      reporter: ['text', 'html', 'lcov'], // lcov is read by SonarQube
      thresholds: { lines: 90, branches: 85, 'src/pricing/**': { lines: 100, branches: 100 } },
    },
  },
});
