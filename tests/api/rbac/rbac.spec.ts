import type { GiteaClient } from '../../../src/api/client.ts';
import type { RepositoryRef } from '../../../src/api/types.ts';
import { accounts, type Role } from '../../../src/config/roles.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import type { RepositoryFactory } from '../../../src/fixtures/repositories.ts';
import type { UserFactory } from '../../../src/fixtures/users.ts';
import {
  privateOrganization,
  privateRepository,
  publicRepository,
  roles,
  siteAdministration,
  type Action,
  type RepositoryTarget,
  type SiteTarget,
} from './matrix.ts';

/**
 * Runs the action once per role and returns the whole row. An action that changes data gets a fresh
 * target for every role, so one role never sees what another one did.
 */
async function observe<Target>(
  action: Action<Target>,
  clients: Readonly<Record<Role, GiteaClient>>,
  arrange: () => Promise<Target>,
): Promise<Record<string, number>> {
  const shared = action.readOnly ? await arrange() : undefined;
  const cells = roles.map(async (role) => {
    const { status } = await action.run(clients[role], shared ?? (await arrange()));
    return [role, status] as const;
  });
  // If one role fails, the others still finish before the teardown deletes their repositories.
  await Promise.allSettled(cells);
  return Object.fromEntries(await Promise.all(cells));
}

async function addBranch(owner: GiteaClient, ref: RepositoryRef, branch: string): Promise<void> {
  await owner.call('post', '/repos/{owner}/{repo}/contents/{filepath}', {
    path: { ...ref, filepath: `${branch}.txt` },
    body: { content: '', message: `Add ${branch}`, branch: 'main', new_branch: branch },
  });
}

async function openPullRequest(owner: GiteaClient, ref: RepositoryRef): Promise<number> {
  await addBranch(owner, ref, 'proposal');
  const { number = 0 } = await owner.call('post', '/repos/{owner}/{repo}/pulls', {
    path: ref,
    body: { title: 'Existing pull request', head: 'proposal', base: 'main' },
  });
  const isMergeable = async () => {
    const pull = await owner.call('get', '/repos/{owner}/{repo}/pulls/{index}', {
      path: { ...ref, index: number },
    });
    return pull.mergeable;
  };
  // Gitea checks for conflicts in the background and refuses to merge until it is done.
  await expect.poll(isMergeable, { intervals: [50, 100, 200] }).toBe(true);
  return number;
}

async function arrangeRepository(
  repositories: RepositoryFactory,
  owner: GiteaClient,
  { needs = [] }: Action<RepositoryTarget>,
  isPrivate: boolean,
): Promise<RepositoryTarget> {
  const ref = await repositories.create({
    private: isPrivate,
    collaborators: { reader: 'read', writer: 'write' },
  });
  const target = { ...ref, issue: 0, pull: 0, label: 0 };
  if (needs.includes('branch')) await addBranch(owner, ref, 'feature');
  if (needs.includes('issue')) {
    const body = { title: 'Existing issue' };
    const issue = await owner.call('post', '/repos/{owner}/{repo}/issues', { path: ref, body });
    target.issue = issue.number ?? 0;
  }
  if (needs.includes('label')) {
    const body = { name: 'existing', color: '#aabbcc' };
    const label = await owner.call('post', '/repos/{owner}/{repo}/labels', { path: ref, body });
    target.label = label.id ?? 0;
  }
  if (needs.includes('pull')) target.pull = await openPullRequest(owner, ref);
  return target;
}

/** The lists need no target of their own. */
function arrangeUser(users: UserFactory, { readOnly }: Action<SiteTarget>): Promise<SiteTarget> {
  return readOnly ? Promise.resolve(accounts.reader) : users.create();
}

test.describe('Private repository', () => {
  for (const action of privateRepository) {
    test(action.name, async ({ api, repositories }) => {
      const observed = await observe(action, api, () =>
        arrangeRepository(repositories, api.owner, action, true),
      );
      expect(observed).toEqual(action.expected);
    });
  }
});

test.describe('Public repository', () => {
  for (const action of publicRepository) {
    test(action.name, async ({ api, repositories }) => {
      const observed = await observe(action, api, () =>
        arrangeRepository(repositories, api.owner, action, false),
      );
      expect(observed).toEqual(action.expected);
    });
  }
});

test.describe('Private organization', () => {
  for (const action of privateOrganization) {
    test(action.name, async ({ api, organizations }) => {
      const observed = await observe(action, api, async () => {
        const org = await organizations.create('private');
        const writers = await organizations.createTeam(org, {
          permission: 'write',
          members: ['writer'],
        });
        await organizations.createTeam(org, { permission: 'read', members: ['reader'] });
        return { org, writersTeam: writers.id };
      });
      expect(observed).toEqual(action.expected);
    });
  }
});

test.describe('Site administration', () => {
  for (const action of siteAdministration) {
    test(action.name, async ({ api, connect, users }) => {
      const scopes = ['write:admin'] as const;
      const clients = {
        admin: api.admin,
        owner: await connect(accounts.owner, scopes),
        writer: await connect(accounts.writer, scopes),
        reader: await connect(accounts.reader, scopes),
        outsider: await connect(accounts.outsider, scopes),
        anonymous: api.anonymous,
      };
      const observed = await observe(action, clients, () => arrangeUser(users, action));
      expect(observed).toEqual(action.expected);
    });
  }
});
