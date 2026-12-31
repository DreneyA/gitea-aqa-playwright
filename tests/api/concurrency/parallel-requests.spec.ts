import type { ApiResult, GiteaClient } from '../../../src/api/client.ts';
import { accounts } from '../../../src/config/roles.ts';
import { closeEvents, mergedPullRequest, repositoryCounters } from '../../../src/db/queries.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { openPullRequest } from '../../../src/fixtures/pull-requests.ts';
import type { RepositoryRef } from '../../../src/api/types.ts';

const repo = '/repos/{owner}/{repo}';

// On a busy server a race sometimes does not happen: one request is finished before the other starts. A
// test marked with test.fail would then pass and be reported, so these tests repeat the race.
const ROUNDS = 3;

const together = <T>(count: number, send: (n: number) => Promise<T>): Promise<T[]> =>
  Promise.all(Array.from({ length: count }, (_, n) => send(n)));

const statuses = (results: readonly ApiResult<unknown>[]): number[] =>
  results.map(({ status }) => status).sort((a, b) => a - b);

const mergeTogether = (client: GiteaClient, ref: RepositoryRef, index: number) =>
  together(3, () =>
    client.send('post', `${repo}/pulls/{index}/merge`, {
      path: { ...ref, index },
      body: { do: 'merge' },
    }),
  );

test('parallel merges of one pull request merge it once', async ({ api, db, repositories }) => {
  const path = await repositories.create();
  const index = await openPullRequest(api.owner, path);

  const results = await mergeTogether(api.owner, path, index);

  expect(results.filter(({ status }) => status === 200)).toHaveLength(1);
  const { id = 0 } = await api.owner.call('get', repo, { path });
  const [head, ...history] = await api.owner.call('get', `${repo}/commits`, { path });
  expect(head?.parents).toHaveLength(2);
  // The merge, the commit of the pull request and the first commit.
  expect(history).toHaveLength(2);
  expect(await mergedPullRequest(db, id)).toEqual({
    has_merged: true,
    is_closed: true,
    merged_commit_id: head?.sha,
    merger: accounts.owner.username,
  });
  const { stored, counted } = await repositoryCounters(db, id);
  expect(stored).toEqual(counted);
  expect(stored).toMatchObject({ pulls: 1, closedPulls: 1 });
});

test('a merge that comes second is refused with a reason', async ({ api, repositories }) => {
  const path = await repositories.create();
  const results: number[][] = [];
  for (let n = 0; n < ROUNDS; n++) {
    const names = { branch: `proposal-${n}`, filepath: `proposal-${n}.txt` };
    const index = await openPullRequest(api.owner, path, names);
    results.push(statuses(await mergeTogether(api.owner, path, index)));

    // A merge sent after the first one has finished gets this answer.
    const late = await api.owner.send('post', `${repo}/pulls/{index}/merge`, {
      path: { ...path, index },
      body: { do: 'merge' },
    });
    expect(late).toMatchObject({ status: 405, body: { message: 'The PR is already merged' } });
  }

  test.fail(true, 'docs/findings.md F-07: Gitea answers 500 with an empty message');
  expect(results).toEqual(results.map(() => [200, 405, 405]));
});

test('a repository name taken at the same moment is a conflict', async ({ api, repositories }) => {
  const results: number[][] = [];
  // This one is missed most often, in one of four attempts under load.
  for (let n = 0; n < 10; n++) {
    const { repo: name } = repositories.reserve();
    results.push(
      statuses(await together(2, () => api.owner.send('post', '/user/repos', { body: { name } }))),
    );
  }

  expect(results.map(([created]) => created)).toEqual(results.map(() => 201));
  test.fail(true, 'docs/findings.md F-08: Gitea answers 500 with an empty message');
  expect(results).toEqual(results.map(() => [201, 409]));
});

test('issues created in parallel get numbers without gaps', async ({ api, db, repositories }) => {
  const path = await repositories.create();

  const created = await together(10, (n) =>
    api.owner.call('post', `${repo}/issues`, { path, body: { title: `Issue ${n}` } }),
  );

  const numbers = created.map(({ number = 0 }) => number).sort((a, b) => a - b);
  expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const { id = 0 } = await api.owner.call('get', repo, { path });
  const { stored } = await repositoryCounters(db, id);
  expect(stored).toMatchObject({ issues: 10, closedIssues: 0 });
});

test('an issue closed by parallel requests is counted once', async ({ api, db, repositories }) => {
  const path = await repositories.create();
  const issue = await api.owner.call('post', `${repo}/issues`, { path, body: { title: 'Close' } });

  const results = await together(4, () =>
    api.owner.send('patch', `${repo}/issues/{index}`, {
      path: { ...path, index: issue.number ?? 0 },
      body: { state: 'closed' },
    }),
  );

  // Closing a closed issue is fine. Losing the race in the middle of it is a conflict.
  const answers = results.map(({ status, body }) => [
    status,
    (body as { message?: string }).message,
  ]);
  expect(answers).toContainEqual([201, undefined]);
  expect([
    [201, undefined],
    [400, 'the issue is already changed'],
  ]).toEqual(expect.arrayContaining(answers));
  const { id = 0 } = await api.owner.call('get', repo, { path });
  const { stored } = await repositoryCounters(db, id);
  expect(stored).toMatchObject({ issues: 1, closedIssues: 1 });
  expect(await closeEvents(db, issue.id ?? 0)).toBe(1);
});

test('forks and their source can be deleted at the same time', async ({ api, repositories }) => {
  // One fork is not enough: the race is missed when the requests arrive 20 ms apart, as on a CI runner.
  const forkOwners = ['writer', 'reader', 'outsider'] as const;
  const results: number[][] = [];
  for (let n = 0; n < ROUNDS; n++) {
    const source = await repositories.create({ private: false });
    for (const role of forkOwners) {
      repositories.track({ ...source, owner: accounts[role].username });
      await api[role].call('post', `${repo}/forks`, { path: source, body: {} });
    }

    const deletions = await Promise.all([
      ...forkOwners.map((role) =>
        api[role].send('delete', repo, {
          path: { ...source, owner: accounts[role].username },
        }),
      ),
      // Last, because the forks no longer race when the source is gone.
      api.owner.send('delete', repo, { path: source }),
    ]);
    results.push(statuses(deletions));
  }

  expect(results.map(([deleted]) => deleted)).toEqual(results.map(() => 204));
  test.fail(true, 'docs/findings.md F-04: one request ends in a database deadlock');
  expect(results).toEqual(results.map(() => [204, 204, 204, 204]));
});
