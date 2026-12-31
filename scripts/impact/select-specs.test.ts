import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectSpecs } from './select-specs.ts';

const files = new Map([
  ['playwright.config.ts', `import { env } from './src/config/env.ts';`],
  ['src/config/env.ts', ''],
  ['src/db/queries.ts', ''],
  ['src/builders/files.ts', ''],
  [
    'src/pages/app.ts',
    `import { IssuePage } from './issue-page.ts';
     import { SignInPage } from './sign-in-page.ts';
     export class App { readonly issue: IssuePage; readonly signIn: SignInPage; }`,
  ],
  ['src/pages/issue-page.ts', 'export class IssuePage {}'],
  ['src/pages/sign-in-page.ts', 'export class SignInPage {}'],
  ['src/pages/forgotten-page.ts', 'export class ForgottenPage {}'],
  ['src/fixtures/index.ts', `import { App } from '../pages/app.ts';`],
  ['tests/setup/auth.setup.ts', `import { test } from '../../src/fixtures/index.ts'; app.signIn`],
  [
    'tests/api/counters.spec.ts',
    `import {
       issueRow,
     } from '../../src/db/queries.ts';
     import { test } from '../../src/fixtures/index.ts';
     api.owner.send('get', '/issue/1');`,
  ],
  [
    'tests/api/files.spec.ts',
    `import { zip } from "../../src/builders/files.ts";
     import { test } from '../../src/fixtures/index.ts';`,
  ],
  [
    'tests/ui/issues.spec.ts',
    `import { test } from '../../src/fixtures/index.ts'; app.issue.goto()`,
  ],
  [
    'tests/ui/pages.ts',
    `import type { App } from '../../src/pages/app.ts'; (app: App) => app.issue`,
  ],
  ['tests/ui/wcag.spec.ts', `import { pages } from './pages.ts';`],
  ['tests/visual/snapshots.spec.ts', `import { test } from '../../src/fixtures/index.ts';`],
]);
const allSpecs = [...files.keys()].filter((file) => file.endsWith('.spec.ts')).sort();
const select = (...changed: string[]) => selectSpecs(changed, files);

await test('a changed test selects itself', () => {
  assert.deepEqual(select('tests/ui/issues.spec.ts').specs, ['tests/ui/issues.spec.ts']);
});

await test('a changed module selects the tests that import it, also over several lines', () => {
  assert.deepEqual(select('src/db/queries.ts').specs, ['tests/api/counters.spec.ts']);
});

await test('a changed page selects the tests that use it, directly or through a helper', () => {
  assert.deepEqual(select('src/pages/issue-page.ts').specs, [
    'tests/ui/issues.spec.ts',
    'tests/ui/wcag.spec.ts',
  ]);
});

await test('several changes add up', () => {
  assert.deepEqual(select('src/db/queries.ts', 'src/builders/files.ts').specs, [
    'tests/api/counters.spec.ts',
    'tests/api/files.spec.ts',
  ]);
});

await test('a new snapshot selects the visual tests', () => {
  assert.deepEqual(select('tests/visual/snapshots/diff.png').specs, [
    'tests/visual/snapshots.spec.ts',
  ]);
});

for (const file of [
  'README.md',
  'docs/findings.md',
  '.claude/settings.json',
  'perf/scenarios.js',
  'faults/faults.ts',
  'src/config/env.test.ts',
  'tests/ui/deleted.spec.ts',
]) {
  await test(`${file} selects nothing`, () => {
    assert.deepEqual(select(file), { specs: [], everythingBecause: [] });
  });
}

for (const [file, reason] of [
  ['compose.yaml', 'the stand'],
  ['package-lock.json', 'versions'],
  ['src/config/env.ts', 'used by the Playwright configuration'],
  ['src/pages/sign-in-page.ts', 'used by the sign-in setup'],
  ['src/pages/app.ts', 'used by the setup through the fixtures'],
  ['src/pages/forgotten-page.ts', 'a page that App does not have'],
  ['src/api/deleted.ts', 'a deleted module'],
  ['something/new.txt', 'an unknown file'],
] as const) {
  await test(`${file} selects everything: ${reason}`, () => {
    assert.deepEqual(select(file), { specs: allSpecs, everythingBecause: [file] });
  });
}
