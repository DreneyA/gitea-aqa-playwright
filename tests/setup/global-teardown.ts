import type { GiteaClient } from '../../src/api/client.ts';
import { openClient } from '../../src/api/session.ts';
import { revokeLeftoverTokens } from '../../src/api/tokens.ts';
import { runPrefix } from '../../src/builders/names.ts';
import { accounts, type AccountRole } from '../../src/config/roles.ts';
import { runCleanup, runCleanupInOrder } from '../../src/fixtures/cleanup.ts';

interface Leftover {
  readonly name: string;
  readonly remove: () => Promise<unknown>;
}

const isLeftover = (name: string | undefined): name is string => !!name?.startsWith(runPrefix);

async function findRepositories(admin: GiteaClient): Promise<Leftover[]> {
  const found = await admin.call('get', '/repos/search', { query: { q: runPrefix, limit: 50 } });
  return (found.data ?? []).flatMap(({ owner, name }) => {
    if (!owner?.login || !isLeftover(name)) return [];
    const path = { owner: owner.login, repo: name };
    return [
      {
        name: `repository ${path.owner}/${path.repo}`,
        remove: () => admin.call('delete', '/repos/{owner}/{repo}', { path }),
      },
    ];
  });
}

async function findOrganizations(admin: GiteaClient): Promise<Leftover[]> {
  const found: Leftover[] = [];
  // This list has no search, so every page is read.
  for (let page = 1; ; page += 1) {
    const orgs = await admin.call('get', '/admin/orgs', { query: { page, limit: 50 } });
    if (orgs.length === 0) return found;
    for (const { name: org } of orgs) {
      if (!isLeftover(org)) continue;
      found.push({
        name: `organization ${org}`,
        remove: () => admin.call('delete', '/orgs/{org}', { path: { org } }),
      });
    }
  }
}

async function findUsers(admin: GiteaClient): Promise<Leftover[]> {
  const found = await admin.call('get', '/users/search', { query: { q: runPrefix, limit: 50 } });
  return (found.data ?? []).flatMap(({ login: username }) => {
    if (!isLeftover(username)) return [];
    const remove = () =>
      admin.call('delete', '/admin/users/{username}', {
        path: { username },
        query: { purge: true },
      });
    return [{ name: `user ${username}`, remove }];
  });
}

/** Deleting shifts the pages, so the search is repeated until it finds nothing. */
async function deleteAll(
  admin: GiteaClient,
  find: (admin: GiteaClient) => Promise<Leftover[]>,
): Promise<void> {
  let leftovers = await find(admin);
  while (leftovers.length > 0) {
    // One failure does not stop the rest, and it ends the loop.
    await runCleanupInOrder(
      leftovers.map(({ name, remove }) => async () => {
        await remove();
        console.warn(`Sweep: deleted leftover ${name}`);
      }),
    );
    leftovers = await find(admin);
  }
}

async function sweepData(): Promise<void> {
  const admin = await openClient({ kind: 'basic', ...accounts.admin });
  try {
    // An organization cannot be deleted before its repositories.
    await runCleanupInOrder([
      () => deleteAll(admin, findRepositories),
      () => deleteAll(admin, findOrganizations),
      () => deleteAll(admin, findUsers),
    ]);
  } finally {
    await admin.dispose();
  }
}

async function sweepTokens(account: (typeof accounts)[AccountRole]): Promise<void> {
  const count = await revokeLeftoverTokens(account, runPrefix);
  if (count > 0) console.warn(`Sweep: revoked ${count} leftover token(s) of ${account.username}`);
}

/** Deletes what a crashed worker left behind. Normally the fixtures have removed everything. */
export default async function sweep(): Promise<void> {
  await runCleanup([
    sweepData,
    ...Object.values(accounts).map((account) => () => sweepTokens(account)),
  ]);
}
