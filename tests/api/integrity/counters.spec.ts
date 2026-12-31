// Gitea stores counters instead of counting rows. They are compared with the rows after every step.
import { accounts } from '../../../src/config/roles.ts';
import { mergedPullRequest, repositoryCounters } from '../../../src/db/queries.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { openPullRequest } from '../../../src/fixtures/pull-requests.ts';

const repo = '/repos/{owner}/{repo}';

test('issue counters follow close, reopen and delete', async ({ api, db, repositories }) => {
  const path = await repositories.create();
  const { id = 0 } = await api.owner.call('get', repo, { path });
  const setState = (index: number, state: 'open' | 'closed') =>
    api.owner.call('patch', `${repo}/issues/{index}`, {
      path: { ...path, index },
      body: { state },
    });
  const expectCounters = async (issues: number, closedIssues: number) => {
    const { stored, counted } = await repositoryCounters(db, id);
    expect(stored).toEqual({ issues, closedIssues, pulls: 0, closedPulls: 0 });
    expect(stored).toEqual(counted);
  };

  for (const title of ['First', 'Second', 'Third']) {
    await api.owner.call('post', `${repo}/issues`, { path, body: { title } });
  }
  await expectCounters(3, 0);

  await setState(1, 'closed');
  await setState(2, 'closed');
  await expectCounters(3, 2);

  await setState(2, 'open');
  await expectCounters(3, 1);

  await api.owner.call('delete', `${repo}/issues/{index}`, { path: { ...path, index: 1 } });
  await expectCounters(2, 0);
});

test('a merge updates the pull request, its issue and the counters together', async ({
  api,
  db,
  repositories,
}) => {
  const path = await repositories.create({ collaborators: { writer: 'write' } });
  const { id = 0 } = await api.owner.call('get', repo, { path });
  await api.owner.call('post', `${repo}/contents/{filepath}`, {
    path: { ...path, filepath: 'new.txt' },
    body: { content: '', message: 'Add', branch: 'main', new_branch: 'feature' },
  });
  const pull = await api.owner.call('post', `${repo}/pulls`, {
    path,
    body: { title: 'Pull request', head: 'feature', base: 'main' },
  });
  const target = { path: { ...path, index: pull.number ?? 0 } };
  await expect
    .poll(async () => (await api.owner.call('get', `${repo}/pulls/{index}`, target)).mergeable)
    .toBe(true);

  await api.writer.call('post', `${repo}/pulls/{index}/merge`, {
    ...target,
    body: { do: 'merge' },
  });

  const main = await api.owner.call('get', `${repo}/branches/{branch}`, {
    path: { ...path, branch: 'main' },
  });
  expect(await mergedPullRequest(db, id)).toEqual({
    has_merged: true,
    merged_commit_id: main.commit?.id,
    is_closed: true,
    merger: accounts.writer.username,
  });
  const { stored, counted } = await repositoryCounters(db, id);
  expect(stored).toEqual({ issues: 0, closedIssues: 0, pulls: 1, closedPulls: 1 });
  expect(stored).toEqual(counted);
});

test('milestone counters follow close and delete', async ({ api, db, repositories }) => {
  const path = await repositories.create();
  const { id: milestone = 0 } = await api.owner.call('post', `${repo}/milestones`, {
    path,
    body: { title: 'v1' },
  });
  const counters = () =>
    db.rows('SELECT num_issues, num_closed_issues FROM milestone WHERE id = $1', [milestone]);
  for (const title of ['First', 'Second']) {
    await api.owner.call('post', `${repo}/issues`, { path, body: { title, milestone } });
  }
  const first = { path: { ...path, index: 1 } };

  await api.owner.call('patch', `${repo}/issues/{index}`, { ...first, body: { state: 'closed' } });
  expect(await counters()).toEqual([{ num_issues: 2, num_closed_issues: 1 }]);

  await api.owner.call('delete', `${repo}/issues/{index}`, first);
  expect(await counters()).toEqual([{ num_issues: 1, num_closed_issues: 0 }]);
});

test('a repository counts its milestones', async ({ api, db, repositories }) => {
  const path = await repositories.create();
  const { id = 0 } = await api.owner.call('get', repo, { path });
  const counters = () =>
    db.rows('SELECT num_milestones, num_closed_milestones FROM repository WHERE id = $1', [id]);
  const add = (title: string) =>
    api.owner.call('post', `${repo}/milestones`, { path, body: { title } });
  const first = { path: { ...path, id: String((await add('v1')).id) } };
  await add('v2');
  expect(await counters()).toEqual([{ num_milestones: 2, num_closed_milestones: 0 }]);

  await api.owner.call('patch', `${repo}/milestones/{id}`, { ...first, body: { state: 'closed' } });
  expect(await counters()).toEqual([{ num_milestones: 2, num_closed_milestones: 1 }]);

  await api.owner.call('delete', `${repo}/milestones/{id}`, first);
  expect(await counters()).toEqual([{ num_milestones: 1, num_closed_milestones: 0 }]);
});

test('a user counts their repositories', async ({ connect, db, users }) => {
  const user = await users.create();
  const client = await connect(user, ['write:user', 'write:repository']);
  const counter = () =>
    db.rows('SELECT num_repos FROM "user" WHERE lower_name = lower($1)', [user.username]);
  await client.call('post', '/user/repos', { body: { name: 'first' } });
  await client.call('post', '/user/repos', { body: { name: 'second' } });
  expect(await counter()).toEqual([{ num_repos: 2 }]);

  await client.call('delete', repo, { path: { owner: user.username, repo: 'first' } });
  expect(await counter()).toEqual([{ num_repos: 1 }]);
});

test('label counters follow close and delete', async ({ api, db, repositories }) => {
  const path = await repositories.create();
  const { id: label = 0 } = await api.owner.call('post', `${repo}/labels`, {
    path,
    body: { name: 'bug', color: '#ff0000' },
  });
  const counters = () =>
    db.rows('SELECT num_issues, num_closed_issues FROM label WHERE id = $1', [label]);
  for (const title of ['First', 'Second']) {
    await api.owner.call('post', `${repo}/issues`, { path, body: { title, labels: [label] } });
  }
  const first = { path: { ...path, index: 1 } };

  await api.owner.call('patch', `${repo}/issues/{index}`, { ...first, body: { state: 'closed' } });
  expect(await counters()).toEqual([{ num_issues: 2, num_closed_issues: 1 }]);

  await api.owner.call('delete', `${repo}/issues/{index}`, first);
  test.fail(true, 'docs/findings.md F-02: deleting an issue does not update its labels');
  expect(await counters()).toEqual([{ num_issues: 1, num_closed_issues: 0 }]);
});

test('the comment counter follows added and deleted comments', async ({
  api,
  db,
  repositories,
}) => {
  const path = await repositories.create();
  const issue = await api.owner.call('post', `${repo}/issues`, { path, body: { title: 'Issue' } });
  const comment = (body: string) =>
    api.owner.call('post', `${repo}/issues/{index}/comments`, {
      path: { ...path, index: 1 },
      body: { body },
    });
  const counters = () =>
    db.rows(
      `SELECT num_comments AS stored,
              (SELECT count(*) FROM comment WHERE issue_id = issue.id AND type = 0) AS counted
       FROM issue WHERE id = $1`,
      [issue.id],
    );

  const first = await comment('First');
  await comment('Second');
  expect(await counters()).toEqual([{ stored: 2, counted: 2 }]);

  await api.owner.call('delete', `${repo}/issues/comments/{id}`, {
    path: { ...path, id: first.id ?? 0 },
  });
  expect(await counters()).toEqual([{ stored: 1, counted: 1 }]);
});

test('the comment counter of a pull request includes its reviews', async ({
  api,
  db,
  repositories,
}) => {
  const path = await repositories.create();
  const index = await openPullRequest(api.owner, path);
  await api.owner.call('post', `${repo}/pulls/{index}/reviews`, {
    path: { ...path, index },
    body: { event: 'COMMENT', body: 'Review text' },
  });

  const { id = 0 } = await api.owner.call('get', repo, { path });
  const REVIEW = 22;
  const [counter] = await db.rows(
    `SELECT num_comments AS stored,
            (SELECT count(*) FROM comment WHERE issue_id = issue.id AND type IN (0, $2)) AS counted
     FROM issue WHERE repo_id = $1`,
    [id, REVIEW],
  );
  expect(counter).toHaveProperty('counted', 1);
  test.fail(true, 'docs/findings.md F-10: a review does not update the counter');
  expect(counter).toHaveProperty('stored', 1);
});

test('star, watch and fork counters follow their rows', async ({ api, db, repositories }) => {
  const path = await repositories.create({ private: false });
  const { id = 0 } = await api.owner.call('get', repo, { path });
  const fork = repositories.reserve(accounts.reader.username);
  const counters = async () => {
    const [row] = await db.rows(
      `SELECT num_stars, (SELECT count(*) FROM star WHERE repo_id = r.id) AS stars,
              num_watches, (SELECT count(*) FROM watch WHERE repo_id = r.id AND mode <> 2) AS watches,
              num_forks, (SELECT count(*) FROM repository WHERE fork_id = r.id) AS forks
       FROM repository r WHERE id = $1`,
      [id],
    );
    return row;
  };
  // The owner watches a new repository automatically.
  const initial = { num_stars: 0, stars: 0, num_watches: 1, watches: 1, num_forks: 0, forks: 0 };
  expect(await counters()).toEqual(initial);

  await api.reader.call('put', '/user/starred/{owner}/{repo}', { path });
  await api.reader.call('put', `${repo}/subscription`, { path });
  await api.reader.call('post', `${repo}/forks`, { path, body: { name: fork.repo } });
  expect(await counters()).toEqual({
    num_stars: 1,
    stars: 1,
    num_watches: 2,
    watches: 2,
    num_forks: 1,
    forks: 1,
  });

  await api.reader.call('delete', '/user/starred/{owner}/{repo}', { path });
  await api.reader.call('delete', `${repo}/subscription`, { path });
  await api.reader.call('delete', repo, { path: fork });
  expect(await counters()).toEqual(initial);
});
