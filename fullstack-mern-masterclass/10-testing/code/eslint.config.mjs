import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['dist/', 'coverage/', '.mutants/']),
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      // These find real bugs in backend code:
      '@typescript-eslint/no-floating-promises': 'error',        // a forgotten "await"
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { arguments: false } }], // Express 5 handles async routes
      '@typescript-eslint/switch-exhaustiveness-check': 'error', // a new status that nobody handles
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }], // (_req, res) => ...
      '@typescript-eslint/require-await': 'off', // an interface may ask for a promise although one version needs no await
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      complexity: ['warn', 12],
    },
  },
  // node:test returns promises from test(), which nobody awaits
  { files: ['examples/**/*.ts'], rules: { '@typescript-eslint/no-floating-promises': 'off', 'no-console': 'off' } },
  { files: ['src/server.ts'], rules: { 'no-console': 'off' } },
  { files: ['scripts/**/*.mjs', '*.mjs'], languageOptions: { globals: { console: 'readonly', process: 'readonly' } } },
  prettier, // last: switches off all rules about spaces and commas
);
