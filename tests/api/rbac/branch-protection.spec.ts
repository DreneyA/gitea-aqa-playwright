import type { GiteaClient } from '../../../src/api/client.ts';
import type { RepositoryRef } from '../../../src/api/types.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { openPullRequest } from '../../../src/fixtures/pull-requests.ts';

// The page hides the merge button. These tests send the request that a hidden button does not stop.

type PullRef = RepositoryRef & { index: number };

const pull = '/repos/{owner}/{repo}/pulls/{index}';

const merge = (client: GiteaClient, path: PullRef, options: { force_merge?: boolean } = {}) =>
  client.send('post', `${pull}/merge`, { path, body: { do: 'merge', ...options } });

const review = (client: GiteaClient, path: PullRef, event: 'APPROVED' | 'REQUEST_CHANGES') =>
  client.call('post', `${pull}/reviews`, { path, body: { event, body: 'Reviewed' } });

const protectMain = (client: GiteaClient, path: RepositoryRef, rule: object) =>
  client.call('post', '/repos/{owner}/{repo}/branch_protections', {
    path,
    body: { rule_name: 'main', ...rule },
  });

const notApproved = { status: 405, body: { message: 'Does not have enough approvals' } };

test('a writer cannot merge before the required approval, even by force', async ({
  api,
  repositories,
}) => {
  const ref = await repositories.create({ collaborators: { writer: 'write' } });
  await protectMain(api.owner, ref, { required_approvals: 1 });
  const path = { ...ref, index: await openPullRequest(api.writer, ref) };

  expect(await merge(api.writer, path)).toMatchObject(notApproved);
  expect(await merge(api.writer, path, { force_merge: true })).toMatchObject(notApproved);

  await review(api.owner, path, 'APPROVED');
  expect((await merge(api.writer, path)).status).toBe(200);
});

test('requested changes block the merge until the reviewer approves', async ({
  api,
  repositories,
}) => {
  const ref = await repositories.create({ collaborators: { writer: 'write' } });
  // No approval is required, so only the rejection can block the merge.
  await protectMain(api.owner, ref, { required_approvals: 0, block_on_rejected_reviews: true });
  const path = { ...ref, index: await openPullRequest(api.writer, ref) };

  await review(api.owner, path, 'REQUEST_CHANGES');
  expect((await merge(api.writer, path)).status).toBe(405);

  await review(api.owner, path, 'APPROVED');
  expect((await merge(api.writer, path)).status).toBe(200);
});

test('an owner bypasses the rule only on purpose', async ({ api, repositories }) => {
  const ref = await repositories.create({ collaborators: { writer: 'write' } });
  await protectMain(api.owner, ref, { required_approvals: 1 });
  const path = { ...ref, index: await openPullRequest(api.writer, ref) };

  expect(await merge(api.owner, path)).toMatchObject(notApproved);
  expect((await merge(api.owner, path, { force_merge: true })).status).toBe(200);
});

test('a rule for administrators binds the owner and the site admin', async ({
  api,
  repositories,
}) => {
  const ref = await repositories.create({ collaborators: { writer: 'write' } });
  await protectMain(api.owner, ref, { required_approvals: 1, block_admin_merge_override: true });
  const path = { ...ref, index: await openPullRequest(api.writer, ref) };

  for (const client of [api.owner, api.admin]) {
    expect(await merge(client, path, { force_merge: true })).toMatchObject(notApproved);
  }
});
