// Fills the generated blocks of README.md: test counts come from Playwright, the access matrix from
// the data that the tests use. With --check nothing is written, and an outdated README is an error.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import {
  privateOrganization,
  privateRepository,
  publicRepository,
  roles,
  siteAdministration,
  type Expected,
} from '../tests/api/rbac/matrix.ts';

const README = 'README.md';

const areas: Readonly<Record<string, string>> = {
  'api/rbac': 'Role × action matrix, token scopes, teams, forks, branch protection',
  'api/privacy':
    'Private data in direct requests, lists, search, feeds and error texts; foreign ids (IDOR)',
  'api/contract': 'Real responses against the OpenAPI document of the running server',
  'api/integrity': 'PostgreSQL after API operations: rights, counters, links, leftovers of deletes',
  'api/migration':
    'Copy of a repository against its source, repeat, wrong token or address, blocked hosts',
  'api/webhooks':
    'Signature, payload, filters, a failing or slow receiver, blocked addresses, redirects',
  'api/files': 'Size, type, renamed files, hostile names and archives, how files are served',
  'api/concurrency': 'Parallel merge, create, close and delete: one effect, a clear answer',
  'ui/journeys':
    'Sign-up, sign-in, sessions, repositories, issues, review and merge, organizations, webhooks, search',
  'ui/files': 'An uploaded SVG with a script, markup in a file name',
  'ui/concurrency': 'Double clicks and a merge from an outdated window',
  'ui/accessibility': 'WCAG 2.1 AA with axe on 12 pages against a baseline of known violations',
  visual: 'Snapshots of the sign-in form, rendered Markdown and code',
};

interface Suite {
  specs?: { file: string; tests: { projectName: string }[] }[];
  suites?: Suite[];
}

function* testFiles({ specs = [], suites = [] }: Suite): Generator<string> {
  for (const { file, tests } of specs) {
    if (tests.some(({ projectName }) => projectName !== 'setup')) yield file;
  }
  for (const suite of suites) yield* testFiles(suite);
}

function coverage(): string {
  const cli = 'node_modules/@playwright/test/cli.js';
  const output = execFileSync(process.execPath, [cli, 'test', '--list', '--reporter=json'], {
    env: { ...process.env, VISUAL_TESTS: '1' },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const counts = new Map(Object.keys(areas).map((area) => [area, 0]));
  let total = 0;
  for (const file of testFiles(JSON.parse(output) as Suite)) {
    const area = Object.keys(areas).find((name) => file.startsWith(`${name}/`));
    if (!area) throw new Error(`${file} belongs to no area, add one in scripts/update-docs.ts`);
    counts.set(area, (counts.get(area) ?? 0) + 1);
    total += 1;
  }
  const rows = [...counts].map(([area, n]) => `| \`tests/${area}\` | ${areas[area]} | ${n} |`);
  const actions = [privateRepository, publicRepository, privateOrganization, siteAdministration]
    .map(({ length }) => length)
    .reduce((sum, length) => sum + length);
  return ['| Area | What is checked | Tests |', '| --- | --- | ---: |', ...rows]
    .concat(
      `| **Total** | | **${total}** |`,
      '',
      `A matrix test checks one action for all ${roles.length} roles: ${actions} tests cover ` +
        `${actions * roles.length} role and action pairs.`,
    )
    .join('\n');
}

function matrix(actions: readonly { name: string; expected: Expected }[]): string {
  const cell = (status: number) => `${status < 300 ? '✅' : '⛔'} ${status}`;
  return [
    `| Action | ${roles.join(' | ')} |`,
    `| --- | ${roles.map(() => '---').join(' | ')} |`,
    ...actions.map(
      ({ name, expected }) =>
        `| ${name} | ${roles.map((role) => cell(expected[role])).join(' | ')} |`,
    ),
  ].join('\n');
}

const blocks: Readonly<Record<string, () => string>> = {
  coverage,
  'matrix:private-repository': () => matrix(privateRepository),
  'matrix:public-repository': () => matrix(publicRepository),
  'matrix:organization': () => matrix(privateOrganization),
  'matrix:site': () => matrix(siteAdministration),
};

const current = readFileSync(README, 'utf8');
let updated = current;
for (const [name, render] of Object.entries(blocks)) {
  const block = new RegExp(`(<!-- begin:${name} -->)[\\s\\S]*?(<!-- end:${name} -->)`);
  if (!block.test(updated)) throw new Error(`${README} has no block "${name}"`);
  updated = updated.replace(block, (_, begin, end) => `${begin}\n\n${render()}\n\n${end}`);
}
updated = await format(updated, { ...(await resolveConfig(README)), filepath: README });

if (updated === current) {
  console.log(`${README} is up to date`);
} else if (process.argv.includes('--check')) {
  console.error(`${README} is outdated. Run: npm run docs:update`);
  process.exitCode = 1;
} else {
  writeFileSync(README, updated);
  console.log(`${README} updated`);
}
