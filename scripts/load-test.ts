// Load test of three endpoints: node scripts/load-test.ts smoke | load
import { spawnSync } from 'node:child_process';
import { openClient } from '../src/api/session.ts';
import { issueToken, revokeToken } from '../src/api/tokens.ts';
import { runPrefix, uniqueName } from '../src/builders/names.ts';
import { env } from '../src/config/env.ts';
import { accounts } from '../src/config/roles.ts';
import { runCleanupInOrder, type CleanupStep } from '../src/fixtures/cleanup.ts';

interface Metric {
  readonly values: Readonly<Record<string, number>>;
  readonly thresholds?: Readonly<Record<string, { readonly ok: boolean }>>;
}

const mode = process.argv[2];
if (mode !== 'smoke' && mode !== 'load') throw new Error('Usage: load-test.ts smoke | load');

const { owner } = accounts;
const tokenName = uniqueName('load');
const cleanup: CleanupStep[] = [];

/** Ten repositories for the search. The first has 60 issues, more than one page. */
async function prepare(): Promise<string> {
  const client = await openClient({ kind: 'basic', ...owner });
  cleanup.push(() => client.dispose());
  const names = Array.from({ length: 10 }, () => uniqueName('load'));
  for (const name of names) {
    await client.call('post', '/user/repos', { body: { name, private: true, auto_init: true } });
    cleanup.unshift(async () => {
      await client.call('delete', '/repos/{owner}/{repo}', {
        path: { owner: owner.username, repo: name },
      });
    });
  }
  const [repo = ''] = names;
  for (let index = 1; index <= 60; index += 1) {
    await client.call('post', '/repos/{owner}/{repo}/issues', {
      path: { owner: owner.username, repo },
      body: { title: `Issue ${index}`, body: 'Text '.repeat(50) },
    });
  }
  return repo;
}

function runK6(variables: Readonly<Record<string, string>>): Readonly<Record<string, Metric>> {
  // Only the names are on the command line. The values, with the token, stay in the environment.
  const flags = Object.keys(variables).flatMap((name) => ['-e', name]);
  const args = ['compose', 'run', '--rm', '-T', ...flags, 'k6', 'run', '--quiet', 'scenarios.js'];
  const { status, stdout, error } = spawnSync('docker', args, {
    env: { ...process.env, ...variables },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (error) throw error;
  // 99: k6 finished, but a threshold is crossed. The table shows which one.
  if (status !== 0 && status !== 99) throw new Error(`k6 stopped with code ${status}`);
  return JSON.parse(stdout) as Record<string, Metric>;
}

try {
  const token = await issueToken(owner, tokenName, ['read:issue', 'read:repository']);
  cleanup.push(() => revokeToken(owner, tokenName));
  const metrics = runK6({
    MODE: mode,
    BASE_URL: env.baseUrl,
    TOKEN: token,
    OWNER: owner.username,
    REPO: await prepare(),
    SEARCH: runPrefix,
  });

  const trend = 'http_req_duration{scenario:';
  const round = (value = 0) => Number(value.toFixed(1));
  console.table(
    Object.fromEntries(
      Object.entries(metrics)
        .filter(([name]) => name.startsWith(trend))
        .map(([name, { values }]) => [
          name.slice(trend.length, -1),
          {
            requests: values['count'],
            'median, ms': round(values['med']),
            'p95, ms': round(values['p(95)']),
            'max, ms': round(values['max']),
          },
        ]),
    ),
  );
  const thresholds = Object.entries(metrics).flatMap(([name, metric]) =>
    Object.entries(metric.thresholds ?? {}).map(([rule, { ok }]) => ({
      ok,
      text: `${name} ${rule}`,
    })),
  );
  if (thresholds.length === 0) throw new Error('k6 returned no thresholds');
  const crossed = thresholds.filter(({ ok }) => !ok);
  for (const { text } of crossed) console.error(`Threshold crossed: ${text}`);
  if (crossed.length === 0) console.log(`All ${thresholds.length} thresholds are met`);
  else process.exitCode = 1;
} finally {
  await runCleanupInOrder(cleanup);
}
