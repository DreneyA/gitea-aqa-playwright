import type { GiteaClient } from '../../src/api/client.ts';
import { openClient } from '../../src/api/session.ts';
import { revokeLeftoverTokens } from '../../src/api/tokens.ts';
import { runPrefix } from '../../src/builders/names.ts';
import { accounts } from '../../src/config/roles.ts';
import { runCleanup } from '../../src/fixtures/cleanup.ts';

async function findLeftovers(admin: GiteaClient): Promise<{ owner: string; repo: string }[]> {
  const found = await admin.call('get', '/repos/search', { query: { q: runPrefix, limit: 50 } });
  return (found.data ?? []).flatMap(({ owner, name }) =>
    owner?.login && name?.startsWith(runPrefix) ? [{ owner: owner.login, repo: name }] : [],
  );
}

async function sweepRepositories(): Promise<void> {
  const admin = await openClient({ kind: 'basic', ...accounts.admin });
  try {
    // Deleting shifts the pages, so the first page is read again until it is empty.
    let leftovers = await findLeftovers(admin);
    while (leftovers.length > 0) {
      for (const path of leftovers) {
        await admin.call('delete', '/repos/{owner}/{repo}', { path });
        console.warn(`Sweep: deleted leftover repository ${path.owner}/${path.repo}`);
      }
      leftovers = await findLeftovers(admin);
    }
  } finally {
    await admin.dispose();
  }
}

/** Deletes what a crashed worker left behind. Normally the fixtures have removed everything. */
export default async function sweep(): Promise<void> {
  await runCleanup([
    sweepRepositories,
    ...Object.values(accounts).map((account) => async () => {
      const count = await revokeLeftoverTokens(account, runPrefix);
      if (count > 0) {
        console.warn(`Sweep: revoked ${count} leftover token(s) of ${account.username}`);
      }
    }),
  ]);
}
