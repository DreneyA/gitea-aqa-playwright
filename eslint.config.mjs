import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import playwright from 'eslint-plugin-playwright';
import tseslint from 'typescript-eslint';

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
    files: ['**/*.mjs'],
    languageOptions: {
      globals: {
        Buffer: 'readonly',
        clearTimeout: 'readonly',
        console: 'readonly',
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
    rules: {
      'playwright/no-wait-for-timeout': 'error',
      'playwright/no-networkidle': 'error',
      'playwright/no-force-option': 'error',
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
