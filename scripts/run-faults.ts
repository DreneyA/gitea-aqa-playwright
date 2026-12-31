// Breaks the local stand on purpose and checks that the tests notice: node scripts/run-faults.ts [--save]
// Do not run other tests at the same time. An interrupted run is repaired by the next one.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { faults, type Fault } from '../faults/faults.ts';

interface Suite {
  readonly title: string;
  readonly specs?: readonly {
    readonly title: string;
    readonly tests: readonly {
      readonly status: string;
      readonly results: readonly { readonly errors: readonly { readonly message?: string }[] }[];
    }[];
  }[];
  readonly suites?: readonly Suite[];
}
interface Outcome {
  readonly title: string;
  readonly failed: boolean;
  /** An assertion failed. A broken setup or a server error would prove nothing. */
  readonly byAssertion: boolean;
}

/** Runs as the owner of the database. The tests have a role that can only read. */
function sql(query: string): void {
  const args = ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'gitea', '-d', 'gitea'];
  const { status, stderr, error } = spawnSync(
    'docker',
    [...args, '-q', '-1', '-v', 'ON_ERROR_STOP=1'],
    { input: query, encoding: 'utf8' },
  );
  if (error) throw error;
  if (status !== 0) throw new Error(`The database refused the change: ${stderr}`);
}

const repair = (): void => {
  sql('SET client_min_messages = warning; DROP FUNCTION IF EXISTS qa_fault CASCADE;');
};

const install = ({ trigger: { on, body } }: Fault): void => {
  sql(`CREATE FUNCTION qa_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN ${body} END $$;
       CREATE TRIGGER qa_fault BEFORE ${on} FOR EACH ROW EXECUTE FUNCTION qa_fault();`);
};

function* outcomes({ specs = [], suites = [] }: Suite, group = ''): Generator<Outcome> {
  for (const { title, tests } of specs) {
    for (const { status, results } of tests) {
      const messages = results.flatMap(({ errors }) => errors.map(({ message = '' }) => message));
      yield {
        title: group + title,
        failed: status === 'unexpected',
        byAssertion: messages.some((message) => message.includes('expect(')),
      };
    }
  }
  for (const suite of suites) yield* outcomes(suite, `${group}${suite.title} › `);
}

function runTests(files: readonly string[]): Outcome[] {
  const args = ['node_modules/@playwright/test/cli.js', 'test', '--project=api', '--retries=0'];
  const { stdout, stderr, error } = spawnSync(
    process.execPath,
    [...args, '--reporter=json', ...files.map((file) => `tests/${file}`)],
    {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      // Colours would split the text that is searched for.
      env: { ...process.env, FORCE_COLOR: '0', PLAYWRIGHT_JSON_OUTPUT_FILE: '' },
    },
  );
  if (error) throw error;
  if (!stdout.startsWith('{')) throw new Error(`The tests did not start: ${stdout}${stderr}`);
  // The first level of suites are the files. Their names are not part of a title.
  const { suites = [] } = JSON.parse(stdout) as Suite;
  const found = suites.flatMap((file) => [...outcomes(file)]);
  if (found.length === 0) throw new Error(`No tests in ${files.join(', ')}`);
  return found;
}

repair();
const healthy = runTests([...new Set(faults.flatMap(({ files }) => files))]);
const alreadyRed = healthy.filter(({ failed }) => failed).map(({ title }) => title);
if (alreadyRed.length > 0) {
  throw new Error(`Without a fault these tests must pass: ${alreadyRed.join('; ')}`);
}
console.log(`Without a fault: ${healthy.length} tests pass`);

const report: { id: string; failed: number; of: number }[] = [];
const problems: string[] = [];
for (const fault of faults) {
  let results: Outcome[];
  try {
    install(fault);
    results = runTests(fault.files);
  } finally {
    repair();
    if (fault.cleanup) sql(fault.cleanup);
  }
  const missed = fault.caughtBy.filter((title) => {
    const named = results.filter((test) => test.title === title);
    return named.length === 0 || !named.every((test) => test.failed && test.byAssertion);
  });
  const failed = results.filter((test) => test.failed);
  console.log(`${missed.length === 0 ? 'Caught' : 'MISSED'}  ${fault.id}: ${fault.defect}`);
  for (const { title, byAssertion } of failed) {
    console.log(`        ${byAssertion ? 'assertion' : 'other error'}: ${title}`);
  }
  if (missed.length > 0) problems.push(`${fault.id} was not noticed by: ${missed.join('; ')}`);
  report.push({ id: fault.id, failed: failed.length, of: results.length });
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`All ${faults.length} faults are caught`);
  if (process.argv.includes('--save')) {
    writeFileSync('faults/results.json', `${JSON.stringify(report, null, 2)}\n`);
  }
}
