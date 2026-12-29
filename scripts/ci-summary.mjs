// Prints a Markdown summary of a Playwright JSON report. Flaky tests get their own section:
// the run already fails because of them (failOnFlakyTests), here they are named.
import { readFileSync } from 'node:fs';

const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));

function* tests(suite, parents = []) {
  const titles = suite.title ? [...parents, suite.title] : parents;
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests) {
      yield { status: test.status, name: [test.projectName, ...titles, spec.title].join(' › ') };
    }
  }
  for (const child of suite.suites ?? []) yield* tests(child, titles);
}

const all = report.suites.flatMap((suite) => [...tests(suite)]);
const named = (status) => all.filter((test) => test.status === status).map(({ name }) => name);
const section = (title, names) =>
  names.length > 0 ? `\n### ${title}\n\n${names.map((name) => `- ${name}`).join('\n')}\n` : '';

const { expected, unexpected, flaky, skipped, duration } = report.stats;
const errors = report.errors.length;
const passed = unexpected === 0 && flaky === 0 && errors === 0 && expected > 0;

console.log(`## ${passed ? 'Passed' : 'Failed'}

| Passed | Failed | Flaky | Skipped | Errors outside tests | Duration |
|---:|---:|---:|---:|---:|---:|
| ${expected} | ${unexpected} | ${flaky} | ${skipped} | ${errors} | ${(duration / 1000).toFixed(1)} s |
${section('Failed', named('unexpected'))}${section('Flaky, not counted as passed', named('flaky'))}`);
