// Prints the test files that the changes of this branch can break. With --run it also runs them.
// CI calls it before "npm ci", so it imports nothing from node_modules.
// node scripts/affected-tests.ts [--base origin/main] [--run [arguments for Playwright]]
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { selectSpecs } from './impact/select-specs.ts';

const runAt = process.argv.indexOf('--run');
const ownArguments = process.argv.slice(2, runAt === -1 ? undefined : runAt);
const { values } = parseArgs({
  args: ownArguments,
  options: { base: { type: 'string', default: 'origin/main' } },
});

function git(...args: string[]): string[] {
  const { status, stdout, stderr } = spawnSync('git', args, { encoding: 'utf8' });
  if (status !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`);
  return stdout.split('\0').filter((line) => line !== '');
}

const untracked = git('ls-files', '-z', '--others', '--exclude-standard');
// Compared with the point where the branch started. Includes what is not committed yet.
// --no-renames: a moved file counts as deleted and added, so the old name is not lost.
const changed = [
  ...git('diff', '-z', '--name-only', '--no-renames', '--merge-base', values.base),
  ...untracked,
];
const sources = [...git('ls-files', '-z', 'src', 'tests', 'playwright.config.ts'), ...untracked]
  .filter((file) => file.endsWith('.ts') && existsSync(file))
  .map((file) => [file, readFileSync(file, 'utf8')] as const);

const { specs, everythingBecause } = selectSpecs(changed, new Map(sources));

console.log(`Changed files: ${changed.length}. Test files to run: ${specs.length}.`);
if (everythingBecause.length > 0) {
  console.log(`Everything, because these can change any test: ${everythingBecause.join(', ')}`);
}
for (const spec of specs) console.log(`- ${spec}`);
// CI starts the stand only when this is not 0.
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `count=${specs.length}\n`);

if (runAt !== -1) {
  // Snapshots are compared only in the Linux container that made them.
  const visual = specs.filter((spec) => spec.startsWith('tests/visual/'));
  const others = specs.filter((spec) => !visual.includes(spec));
  const extra = process.argv.slice(runAt + 1);
  const run = (script: string, args: string[]): void => {
    const { status, error } = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
    if (error) throw error;
    if (status !== 0) process.exitCode = 1;
  };
  if (others.length > 0) {
    run('node_modules/@playwright/test/cli.js', ['test', ...others, ...extra]);
  }
  if (visual.length > 0) run('scripts/playwright-container.mjs', ['--project=visual']);
}
