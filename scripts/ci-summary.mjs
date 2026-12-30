// Prints a Markdown summary of a Playwright JSON report. Flaky tests get their own section:
// the run already fails because of them (failOnFlakyTests), here they are named.
// node scripts/ci-summary.mjs <report.json> [--may-be-empty]
import { existsSync, readFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';

const [file, option] = process.argv.slice(2);
// Usually a run without tests is a mistake. Only the affected tests can all belong to another job.
const mayBeEmpty = option === '--may-be-empty';
if (!existsSync(file)) {
  console.log('## Failed\n\nNo test report: the job stopped before the tests. See the job log.');
  process.exit(0);
}
const report = JSON.parse(readFileSync(file, 'utf8'));

function* tests(suite, parents = []) {
  const titles = suite.title ? [...parents, suite.title] : parents;
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests) {
      yield { ...test, name: [test.projectName, ...titles, spec.title].join(' › ') };
    }
  }
  for (const child of suite.suites ?? []) yield* tests(child, titles);
}

const all = report.suites.flatMap((suite) => [...tests(suite)]);
const named = (status) => all.filter((test) => test.status === status).map(({ name }) => name);
const section = (title, names) =>
  names.length > 0 ? `\n### ${title}\n\n${names.map((name) => `- ${name}`).join('\n')}\n` : '';

const knownDefects = all
  .filter((test) => test.expectedStatus === 'failed' && test.status === 'expected')
  .map(({ name }) => name);
const { expected, unexpected, flaky, skipped, duration } = report.stats;
const errors = report.errors.length;
const messages = report.errors.map(
  ({ message = '' }) => stripVTControlCharacters(message).split('\n')[0],
);
const passed =
  unexpected === 0 &&
  flaky === 0 &&
  errors === 0 &&
  (expected > 0 || (mayBeEmpty && all.length === 0));

console.log(`## ${passed ? 'Passed' : 'Failed'}

| Passed | Failed | Flaky | Skipped | Errors outside tests | Duration |
|---:|---:|---:|---:|---:|---:|
| ${expected} | ${unexpected} | ${flaky} | ${skipped} | ${errors} | ${(duration / 1000).toFixed(1)} s |
${section('Failed', named('unexpected'))}${section('Errors outside tests', messages)}${section('Flaky, not counted as passed', named('flaky'))}${section('Known Gitea defects, see docs/findings.md', knownDefects)}`);
