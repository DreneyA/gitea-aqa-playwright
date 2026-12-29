import { openClient } from '../../src/api/session.ts';
import { revokeLeftoverTokens } from '../../src/api/tokens.ts';
import { runPrefix } from '../../src/builders/names.ts';
import { accounts } from '../../src/config/roles.ts';

/** Deletes what a crashed worker left behind. Normally the fixtures have removed everything. */
export default async function sweep(): Promise<void> {
  const admin = await openClient({ kind: 'basic', ...accounts.admin });
  try {
    const found = await admin.call('get', '/repos/search', { query: { q: runPrefix, limit: 50 } });
    const leftovers = (found.data ?? []).filter(({ name }) => name?.startsWith(runPrefix));
    for (const { owner, name } of leftovers) {
      if (!owner?.login || !name) continue;
      await admin.call('delete', '/repos/{owner}/{repo}', {
        path: { owner: owner.login, repo: name },
      });
      console.warn(`Sweep: deleted leftover repository ${owner.login}/${name}`);
    }
  } finally {
    await admin.dispose();
  }
  for (const account of Object.values(accounts)) {
    const count = await revokeLeftoverTokens(account, runPrefix);
    if (count > 0) console.warn(`Sweep: revoked ${count} leftover token(s) of ${account.username}`);
  }
}
