// Stop hook: Claude may finish only when the types are right and the tests that its changes can break pass.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const { stop_hook_active: isSecondTry } = JSON.parse(readFileSync(0, 'utf8'));

function run(command, ...args) {
  const { status, stdout, stderr, error } = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (error) throw error;
  return { ok: status === 0, output: `${stdout}${stderr}`, stdout };
}

/** Ends the hook and lets Claude stop. The user sees the message. */
function allow(systemMessage) {
  if (systemMessage) console.log(JSON.stringify({ systemMessage }));
  process.exit(0);
}

/** Sends Claude back to work, but only once: a failure it cannot fix must not become a loop. */
function reject(title, output) {
  if (isSecondTry) allow(`${title} Claude tried to fix it once and stopped.`);
  console.error(`${title}\n${output.slice(-6000)}`);
  process.exit(2);
}

// A turn that changes nothing, such as an answer to a question, costs no time.
const untracked = run('git', 'ls-files', '-z', '--others', '--exclude-standard').stdout.split('\0');
const diff = run('git', 'diff', '--binary', '--merge-base', 'origin/main');
// Without the diff the state below would look like "nothing changed".
if (!diff.ok) reject('Cannot compare with origin/main.', diff.output);
const hash = createHash('sha256');
hash.update(diff.stdout);
for (const file of untracked.filter(Boolean))
  hash.update(file).update(readFileSync(join(root, file)));
const state = hash.digest('hex');
const cache = join(root, 'node_modules', '.cache', 'claude-stop-check');
if (existsSync(cache) && readFileSync(cache, 'utf8') === state) allow();

const types = run(process.execPath, 'node_modules/typescript/bin/tsc');
if (!types.ok) reject('Typecheck failed.', types.output);

const isStandUp = await import(pathToFileURL(join(root, 'src/config/env.ts')).href)
  .then(({ env }) => fetch(`${env.baseUrl}/api/healthz`, { signal: AbortSignal.timeout(3000) }))
  .then(({ ok }) => ok)
  .catch(() => false);
if (!isStandUp) {
  allow('Typecheck passed. Affected tests did not run: the stand is down (npm run stand:up).');
}

const tests = run(process.execPath, 'scripts/affected-tests.ts', '--run', '--reporter=line');
if (!tests.ok) reject('Affected tests failed.', tests.output);

mkdirSync(join(root, 'node_modules', '.cache'), { recursive: true });
writeFileSync(cache, state);
allow(`Typecheck passed. ${tests.stdout.split('\n', 1)[0]} All passed.`);
