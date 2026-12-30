import { defineConfig, devices } from '@playwright/test';
import { env } from './src/config/env.ts';
import './src/config/run-id.ts';
import { inContainer, runFolder } from './src/config/run-mode.ts';

const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './tests',
  outputDir: runFolder('./test-results'),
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
        ['html', { open: 'never', outputFolder: runFolder('playwright-report') }],
        ['json', { outputFile: `${runFolder('test-results')}/report.json` }],
      ]
    : [['list'], ['html', { open: 'never', outputFolder: runFolder('playwright-report') }]],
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
    ...(inContainer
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
