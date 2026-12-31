// A migration is an ETL job: read a source, transform it, load it. Both sides are in the local Gitea, the
// source belongs to the owner and the result to the writer. Gitea reads its own API over HTTP.
import type { GiteaClient } from '../../../src/api/client.ts';
import type { RepositoryRef, Schemas } from '../../../src/api/types.ts';
import { accounts } from '../../../src/config/roles.ts';
import { env } from '../../../src/config/env.ts';
import { repositoryCounters } from '../../../src/db/queries.ts';
import { expect, test as base } from '../../../src/fixtures/index.ts';
import { openPullRequest } from '../../../src/fixtures/pull-requests.ts';
import { fillRepository, readContent } from './content.ts';

const repo = '/repos/{owner}/{repo}';

/** A migration needs exactly these two. The token belongs to the owner of the private source. */
const test = base.extend<{ sourceToken: string }>({
  sourceToken: async ({ createToken }, use) => {
    await use(await createToken(accounts.owner, ['read:repository', 'read:issue']));
  },
});

const webAddress = ({ owner, repo: name }: RepositoryRef): string =>
  `${env.baseUrl}/${owner}/${name}`;

/** For Git, which has no other way to pass a token. */
const cloneAddress = (ref: RepositoryRef, token: string): string =>
  `${webAddress(ref).replace('://', `://${accounts.owner.username}:${token}@`)}.git`;

/** Copies everything through the API of the source. */
function migrateAll(
  client: GiteaClient,
  { source, target, token }: { source: RepositoryRef; target: RepositoryRef; token: string },
) {
  return client.send('post', '/repos/migrate', {
    body: {
      service: 'gitea',
      clone_addr: webAddress(source),
      auth_token: token,
      repo_owner: target.owner,
      repo_name: target.repo,
      private: true,
      issues: true,
      labels: true,
      milestones: true,
      pull_requests: true,
      releases: true,
    },
  });
}

/** Copies only the Git data from any address. */
function migrateGit(
  client: GiteaClient,
  { from, target }: { from: string; target: RepositoryRef },
) {
  return client.send('post', '/repos/migrate', {
    body: {
      service: 'git',
      clone_addr: from,
      repo_owner: target.owner,
      repo_name: target.repo,
      private: true,
    },
  });
}

test(
  'a migrated repository has the content of its source',
  { tag: '@smoke' },
  async ({ api, db, repositories, sourceToken: token }) => {
    const source = await repositories.create();
    await fillRepository(api.owner, source);
    const target = repositories.reserve(accounts.writer.username);

    const { status, body } = await migrateAll(api.writer, { source, target, token });

    expect(status).toBe(201);
    const expected = await readContent(api.owner, source);
    // An empty source would be equal to an empty result.
    const sizes = Object.entries(expected).map(([name, items]) => [name, items.length]);
    expect(Object.fromEntries(sizes)).toEqual({
      branches: 2,
      tags: 1,
      labels: 1,
      milestones: 2,
      issues: 4,
      comments: 2,
      pulls: 2,
      reviews: 1,
      releases: 1,
    });
    expect(await readContent(api.writer, target)).toEqual(expected);

    const { id = 0 } = body as Schemas['Repository'];
    const { stored, counted } = await repositoryCounters(db, id);
    expect(stored).toEqual({ issues: 2, closedIssues: 1, pulls: 2, closedPulls: 1 });
    expect(stored).toEqual(counted);
  },
);

test('a repeated migration is refused under the same name and equal under a new one', async ({
  api,
  repositories,
  sourceToken: token,
}) => {
  const source = await repositories.create();
  await fillRepository(api.owner, source);
  const target = repositories.reserve(accounts.writer.username);
  const second = repositories.reserve(accounts.writer.username);
  expect((await migrateAll(api.writer, { source, target, token })).status).toBe(201);
  const before = await readContent(api.writer, target);
  // The source moves on. A refused repeat must not bring this into the first copy.
  await api.owner.call('post', `${repo}/issues`, { path: source, body: { title: 'New issue' } });

  const sameName = await migrateAll(api.writer, { source, target, token });
  const newName = await migrateAll(api.writer, { source, target: second, token });

  expect(sameName).toMatchObject({
    status: 409,
    body: { message: 'The repository with the same name already exists.' },
  });
  expect(await readContent(api.writer, target)).toEqual(before);
  expect(newName.status).toBe(201);
  expect(await readContent(api.writer, second)).toEqual(await readContent(api.owner, source));
});

test('an outdated approval is still outdated in the copy', async ({
  api,
  repositories,
  sourceToken: token,
}) => {
  const source = await repositories.create({ collaborators: { writer: 'write' } });
  const index = await openPullRequest(api.owner, source, { branch: 'change' });
  await api.writer.call('post', `${repo}/pulls/{index}/reviews`, {
    path: { ...source, index },
    body: { event: 'APPROVED', body: 'Looks good' },
  });
  await api.owner.call('post', `${repo}/contents/{filepath}`, {
    path: { ...source, filepath: 'not-reviewed.txt' },
    body: { content: '', message: 'Add after the approval', branch: 'change' },
  });
  const readApproval = async (client: GiteaClient, ref: RepositoryRef) => {
    const path = { ...ref, index };
    const [review] = await client.call('get', `${repo}/pulls/{index}/reviews`, { path });
    return { state: review?.state, stale: review?.stale, commit: review?.commit_id };
  };
  const approval = { state: 'APPROVED', stale: true, commit: expect.stringMatching(/^\w{40}$/) };
  await expect.poll(() => readApproval(api.owner, source)).toEqual(approval);
  const target = repositories.reserve(accounts.writer.username);

  expect((await migrateAll(api.writer, { source, target, token })).status).toBe(201);

  const copy = await readApproval(api.writer, target);
  expect(copy.state).toBe('APPROVED');
  test.fail(true, 'docs/findings.md F-13: the commit and the "stale" mark are lost');
  expect(copy).toEqual(await readApproval(api.owner, source));
});

test('a milestone without a due date has none in the copy', async ({
  api,
  repositories,
  sourceToken: token,
}) => {
  const source = await repositories.create();
  await api.owner.call('post', `${repo}/milestones`, { path: source, body: { title: 'v1' } });
  const target = repositories.reserve(accounts.writer.username);

  expect((await migrateAll(api.writer, { source, target, token })).status).toBe(201);

  const [copy] = await api.writer.call('get', `${repo}/milestones`, { path: target });
  expect(copy?.title).toBe('v1');
  test.fail(true, 'docs/findings.md F-15: the copy is due on 1 January 9999');
  expect(copy?.due_on).toBeNull();
});

test('a source that does not exist gives a reason, and the name can be used again', async ({
  api,
  repositories,
  sourceToken: token,
}) => {
  const source = await repositories.create();
  const target = repositories.reserve(accounts.writer.username);
  const missing = cloneAddress(repositories.reserve(), token);

  const failed = await migrateGit(api.writer, { from: missing, target });

  expect(failed).toMatchObject({
    status: 422,
    body: { message: expect.stringContaining('Repository not found') as unknown },
  });
  // Gitea keeps the empty target on purpose: its web page offers a retry there.
  const left = await api.writer.call('get', repo, { path: target });
  expect(left).toMatchObject({ empty: true, private: true });
  await api.writer.call('delete', repo, { path: target });
  expect((await migrateAll(api.writer, { source, target, token })).status).toBe(201);
});

test('a rejected token is reported as a problem of the request', async ({ api, repositories }) => {
  const source = await repositories.create();
  const target = repositories.reserve(accounts.writer.username);

  const { status, body } = await migrateAll(api.writer, { source, target, token: '0'.repeat(40) });

  test.fail(true, 'docs/findings.md F-09: Gitea answers 500 with an empty message');
  expect(String(status)).toMatch(/^4\d\d$/);
  expect(body).toHaveProperty('message', expect.stringMatching(/\S/));
});

test('without a token a private source looks like a missing one', async ({ api, repositories }) => {
  const source = await repositories.create();
  const target = repositories.reserve(accounts.writer.username);
  const other = repositories.reserve(accounts.writer.username);

  const forPrivate = await migrateGit(api.writer, { from: `${webAddress(source)}.git`, target });
  const forMissing = await migrateGit(api.writer, {
    from: `${webAddress(repositories.reserve())}.git`,
    target: other,
  });

  expect(forPrivate.status).toBe(422);
  expect(forPrivate).toEqual(forMissing);
  expect(await api.writer.call('get', repo, { path: target })).toMatchObject({ empty: true });
});

test('a token in the source address is neither stored nor shown', async ({
  api,
  db,
  repositories,
  sourceToken: token,
}) => {
  const source = await repositories.create();
  const target = repositories.reserve(accounts.writer.username);
  const other = repositories.reserve(accounts.writer.username);

  const migrated = await migrateGit(api.writer, { from: cloneAddress(source, token), target });
  const failed = await migrateGit(api.writer, {
    from: cloneAddress(repositories.reserve(), token),
    target: other,
  });

  expect(migrated).toMatchObject({
    status: 201,
    body: { original_url: `${webAddress(source)}.git` },
  });
  expect(failed.status).toBe(422);
  expect(JSON.stringify([migrated, failed])).not.toContain(token);
  const stored = await db.rows(
    `SELECT to_jsonb(r)::text AS row FROM repository r WHERE lower_name = ANY($1)
     UNION ALL SELECT to_jsonb(n)::text FROM notice n WHERE description LIKE '%' || $2 || '%'`,
    [[target.repo, other.repo], other.repo],
  );
  expect(stored).toHaveLength(3);
  expect(JSON.stringify(stored)).not.toContain(token);
});

// The stand lets a migration reach only Gitea itself, see [egress] in compose.yaml.
for (const [what, address] of [
  ['the database server', 'http://postgres:5432/owner/repo.git'],
  ['another port of the same host', 'http://localhost:5432/owner/repo.git'],
  ['a folder on the server', '/data/git/repositories'],
  ['a file address', 'file:///data/git/repositories'],
] as const) {
  test(`a migration from ${what} is refused before anything is created`, async ({
    api,
    repositories,
  }) => {
    const target = repositories.reserve(accounts.writer.username);

    const refused = await migrateGit(api.writer, { from: address, target });

    expect(refused.status).toBe(422);
    expect((await api.writer.send('get', repo, { path: target })).status).toBe(404);
  });
}

test('nobody can migrate into the account of another user', async ({
  api,
  repositories,
  sourceToken: token,
}) => {
  const source = await repositories.create();
  const target = repositories.reserve(accounts.reader.username);

  const { status } = await migrateAll(api.writer, { source, target, token });

  expect(status).toBe(403);
  expect((await api.reader.send('get', repo, { path: target })).status).toBe(404);
});
