import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import playwright from 'eslint-plugin-playwright';
import tseslint from 'typescript-eslint';
import { noHiddenBans } from './eslint-rules/no-hidden-bans.ts';

export default defineConfig(
  {
    ignores: [
      'node_modules/',
      'playwright-report*/',
      'test-results*/',
      'blob-report/',
      '.auth*/',
      'src/api/schema.gen.d.ts',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', name: 'test', package: 'node:test' }] },
      ],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    // Runs in k6, which has its own globals.
    files: ['perf/*.js'],
    languageOptions: { globals: { __ENV: 'readonly', __ITER: 'readonly', open: 'readonly' } },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: {
      globals: {
        AbortSignal: 'readonly',
        Buffer: 'readonly',
        clearTimeout: 'readonly',
        console: 'readonly',
        fetch: 'readonly',
        process: 'readonly',
        setTimeout: 'readonly',
        URL: 'readonly',
      },
    },
  },
  {
    files: ['tests/**/*.ts', 'src/pages/**/*.ts', 'src/fixtures/**/*.ts'],
    ignores: ['**/*.test.ts'],
    extends: [playwright.configs['flat/recommended']],
    plugins: { local: { rules: { 'no-hidden-bans': noHiddenBans } } },
    rules: {
      'local/no-hidden-bans': 'error',
      'playwright/no-wait-for-timeout': 'error',
      'playwright/no-networkidle': 'error',
      // local/no-hidden-bans also finds an option that is kept in a variable.
      'playwright/no-force-option': 'off',
      'playwright/no-raw-locators': 'error',
      'playwright/no-conditional-in-test': 'error',
      'playwright/no-conditional-expect': 'error',
      'playwright/no-skipped-test': 'error',
      'playwright/expect-expect': 'error',
      'playwright/prefer-web-first-assertions': 'error',
    },
  },
  {
    // Fixtures use "use", which is Playwright's callback and not a test.
    files: ['src/fixtures/**/*.ts'],
    rules: {
      'playwright/no-standalone-expect': 'off',
      'no-empty-pattern': 'off',
      // "_" names a fixture that is requested only for its teardown order.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_$' }],
    },
  },
  {
    files: ['src/pages/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@playwright/test',
              importNames: ['expect'],
              message: 'Page Objects expose locators and actions. Assertions belong in tests.',
            },
            ...['node:assert', 'node:assert/strict'].map((name) => ({
              name,
              message: 'Assertions belong in tests.',
            })),
          ],
          patterns: [
            {
              group: ['**/fixtures/*'],
              message: 'Fixtures depend on Page Objects, not the other way round.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['tests/{api,ui,visual}/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [{ name: '@playwright/test', message: 'Import from src/fixtures/index.ts.' }] },
      ],
    },
  },
);
