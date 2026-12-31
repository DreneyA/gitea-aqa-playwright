// Fills the generated blocks of README.md: test counts come from Playwright, the access matrix from
// the data that the tests use. With --check nothing is written, and an outdated README is an error.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import { faults } from '../faults/faults.ts';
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

interface Baseline {
  requestsPerSecond: number;
  measured: {
    date: string;
    gitea: string;
    host: string;
    runs: number;
    p95: Record<string, number[]>;
  };
  limits: Record<string, number>;
}

function load(): string {
  const { requestsPerSecond, measured, limits } = JSON.parse(
    readFileSync('perf/baseline.json', 'utf8'),
  ) as Baseline;
  const names: Readonly<Record<string, string>> = {
    issues: 'List of 50 issues',
    search: 'Repository search',
    file: 'Content of a file',
  };
  return [
    `| Endpoint | p95 in ${measured.runs} runs, ms | Limit for p95, ms |`,
    '| --- | ---: | ---: |',
    ...Object.entries(measured.p95).map(
      ([name, p95]) =>
        `| ${names[name] ?? name} | ${p95.map((ms) => ms.toFixed(0)).join(', ')} | ${limits[name]} |`,
    ),
    '',
    `Measured on ${measured.date} with Gitea ${measured.gitea}, ${requestsPerSecond} requests per second to each ` +
      `endpoint at the same time, on ${measured.host}. The limit is about twice the slowest run.`,
  ].join('\n');
}

interface FaultResult {
  id: string;
  failed: number;
  of: number;
}

function faultTable(): string {
  const results = JSON.parse(readFileSync('faults/results.json', 'utf8')) as FaultResult[];
  if (results.map(({ id }) => id).join() !== faults.map(({ id }) => id).join()) {
    throw new Error('faults/results.json is outdated. Run: npm run test:faults -- --save');
  }
  return [
    '| Risk | Built-in defect | Tests that fail |',
    '| --- | --- | ---: |',
    ...faults.map(({ risk, defect }, index) => {
      const { failed, of } = results[index] ?? { failed: 0, of: 0 };
      return `| ${risk} | ${defect} | ${failed} of ${of} |`;
    }),
    '',
    'The risks are numbered as in the [test strategy](docs/test-strategy.md).',
  ].join('\n');
}

const blocks: Readonly<Record<string, () => string>> = {
  coverage,
  faults: faultTable,
  load,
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
