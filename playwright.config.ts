import { defineConfig, devices } from '@playwright/test';
import { env } from './src/config/env.ts';
import './src/config/run-id.ts';

const isCI = Boolean(process.env.CI);
// Pixels depend on the fonts of the system, so snapshots are compared only in the Playwright container.
// The "playwright" service in compose.yaml sets the variable.
const withVisual = process.env.VISUAL_TESTS === '1';

export default defineConfig({
  testDir: './tests',
  // Its own folder: Playwright empties it at the start, and both runs may go at the same time.
  outputDir: withVisual ? './test-results-visual' : './test-results',
  fullyParallel: true,
  forbidOnly: isCI,
  // The retry only tells a flaky test from a broken one. A flaky test still fails the run.
  retries: isCI ? 1 : 0,
  failOnFlakyTests: true,
  globalTeardown: './tests/setup/global-teardown.ts',
  reporter: isCI
    ? [
        ['list'],
        ['blob'],
        ['html', { open: 'never' }],
        ['json', { outputFile: 'test-results/report.json' }],
      ]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: env.baseUrl,
    locale: 'en-US',
    timezoneId: 'UTC',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'setup',
      testDir: './tests/setup',
      testMatch: '*.setup.ts',
      // Real passwords are typed here and must not end up in an artifact.
      use: { ...devices['Desktop Chrome'], trace: 'off', screenshot: 'off' },
    },
    { name: 'api', testDir: './tests/api' },
    {
      name: 'chromium',
      testDir: './tests/ui',
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      testDir: './tests/ui',
      grep: /@smoke/,
      dependencies: ['setup'],
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      testDir: './tests/ui',
      grep: /@smoke/,
      dependencies: ['setup'],
      use: { ...devices['Desktop Safari'] },
    },
    ...(withVisual
      ? [
          {
            name: 'visual',
            testDir: './tests/visual',
            snapshotPathTemplate: '{testDir}/snapshots/{arg}{ext}',
            dependencies: ['setup'],
            use: { ...devices['Desktop Chrome'] },
          },
        ]
      : []),
  ],
});
