// The database has no foreign keys. Only application code removes dependent rows, and a forgotten
// table is invisible through the API.
import { tablesReferencing } from '../../../src/db/queries.ts';
import { accounts } from '../../../src/config/roles.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

const repo = '/repos/{owner}/{repo}';

test('deleting a repository leaves no rows behind', async ({ api, db, repositories }) => {
  const path = await repositories.create({ private: false, collaborators: { reader: 'write' } });
  const { id = 0 } = await api.owner.call('get', repo, { path });
  await api.owner.call('post', `${repo}/labels`, { path, body: { name: 'bug', color: '#ff0000' } });
  await api.owner.call('post', `${repo}/milestones`, { path, body: { title: 'v1' } });
  const issue = await api.owner.call('post', `${repo}/issues`, { path, body: { title: 'Issue' } });
  await api.owner.call('post', `${repo}/issues/{index}/comments`, {
    path: { ...path, index: 1 },
    body: { body: 'Comment' },
  });
  await api.owner.attach(
    { ...path, index: 1 },
    { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') },
  );
  await api.owner.call('post', `${repo}/releases`, {
    path,
    body: { tag_name: 'v1', target_commitish: 'main' },
  });
  await api.owner.call('post', `${repo}/hooks`, {
    path,
    body: {
      type: 'gitea',
      active: false,
      config: { url: 'http://webhook-receiver:8080/', content_type: 'json' },
    },
  });
  await api.owner.call('post', `${repo}/branch_protections`, { path, body: { rule_name: 'main' } });
  await api.owner.call('put', `${repo}/topics`, { path, body: { topics: ['testing'] } });
  await api.reader.call('put', '/user/starred/{owner}/{repo}', { path });

  const repositoryTables = ['repo_id', 'repository_id'];
  expect(await tablesReferencing(db, repositoryTables, id)).toEqual(
    expect.arrayContaining([
      'access',
      'attachment',
      'collaboration',
      'issue',
      'label',
      'milestone',
      'protected_branch',
      'release',
      'repo_topic',
      'star',
      'watch',
      'webhook',
    ]),
  );
  expect(await tablesReferencing(db, ['issue_id'], issue.id ?? 0)).toContain('comment');

  await api.owner.call('delete', repo, { path });

  await expect.poll(() => tablesReferencing(db, repositoryTables, id)).toEqual([]);
  expect(await tablesReferencing(db, ['issue_id'], issue.id ?? 0)).toEqual([]);
});

test('deleting an issue leaves no rows behind', async ({ api, db, repositories }) => {
  const path = await repositories.create({ collaborators: { writer: 'write' } });
  const label = await api.owner.call('post', `${repo}/labels`, {
    path,
    body: { name: 'bug', color: '#ff0000' },
  });
  const issue = await api.owner.call('post', `${repo}/issues`, {
    path,
    body: { title: 'Issue', labels: [label.id ?? 0], assignees: [accounts.writer.username] },
  });
  const target = { path: { ...path, index: 1 } };
  await api.owner.call('post', `${repo}/issues/{index}/comments`, {
    ...target,
    body: { body: 'Comment' },
  });
  await api.owner.call('post', `${repo}/issues/{index}/reactions`, {
    ...target,
    body: { content: 'heart' },
  });
  await api.owner.attach(target.path, {
    name: 'a.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('a'),
  });
  const id = issue.id ?? 0;
  expect(await tablesReferencing(db, ['issue_id'], id)).toEqual(
    expect.arrayContaining(['attachment', 'comment', 'issue_assignees', 'issue_label', 'reaction']),
  );

  await api.owner.call('delete', `${repo}/issues/{index}`, target);

  await expect.poll(() => tablesReferencing(db, ['issue_id'], id)).toEqual([]);
});

test('deleting an organization removes its teams and members', async ({
  api,
  db,
  organizations,
}) => {
  const org = await organizations.create();
  await organizations.createTeam(org, { permission: 'write', members: ['writer'] });
  const { id = 0 } = await api.owner.call('get', '/orgs/{org}', { path: { org } });
  expect(await tablesReferencing(db, ['org_id'], id)).toEqual([
    'org_user',
    'team',
    'team_unit',
    'team_user',
  ]);

  await api.owner.call('delete', '/orgs/{org}', { path: { org } });

  expect(await tablesReferencing(db, ['org_id', 'owner_id'], id)).toEqual([]);
});

test('deleting an organization removes its labels, webhooks and variables', async ({
  api,
  db,
  organizations,
}) => {
  const org = await organizations.create();
  const { id = 0 } = await api.owner.call('get', '/orgs/{org}', { path: { org } });
  await api.owner.call('post', '/orgs/{org}/labels', {
    path: { org },
    body: { name: 'bug', color: '#ff0000' },
  });
  await api.owner.call('post', '/orgs/{org}/hooks', {
    path: { org },
    body: {
      type: 'gitea',
      active: false,
      config: { url: 'http://webhook-receiver:8080/', content_type: 'json' },
    },
  });
  await api.owner.call('post', '/orgs/{org}/actions/variables/{variablename}', {
    path: { org, variablename: 'STAGE' },
    body: { value: 'test' },
  });
  const columns = ['org_id', 'owner_id'];
  expect(await tablesReferencing(db, columns, id)).toEqual(
    expect.arrayContaining(['action_variable', 'label', 'webhook']),
  );

  await api.owner.call('delete', '/orgs/{org}', { path: { org } });

  test.fail(true, 'docs/findings.md F-03: these rows stay in the database');
  expect(await tablesReferencing(db, columns, id)).toEqual([]);
});

test('purging a user leaves no rows behind', async ({ api, connect, db, users }) => {
  const user = await users.create();
  const client = await connect(user, ['write:issue', 'write:repository', 'write:user']);
  await client.call('post', '/user/repos', { body: { name: 'own', auto_init: true } });
  const path = { owner: user.username, repo: 'own' };
  await client.call('post', `${repo}/issues`, { path, body: { title: 'Issue' } });
  await client.call('put', '/user/following/{username}', {
    path: { username: accounts.reader.username },
  });
  const columns = ['uid', 'user_id', 'owner_id', 'poster_id'];
  expect(await tablesReferencing(db, columns, user.id)).toEqual(
    expect.arrayContaining(['access_token', 'email_address', 'follow', 'issue', 'repository']),
  );

  await api.admin.call('delete', '/admin/users/{username}', {
    path: { username: user.username },
    query: { purge: true },
  });

  await expect.poll(() => tablesReferencing(db, columns, user.id)).toEqual([]);
});

test('an organization that still has repositories is refused with a client error', async ({
  api,
  organizations,
  repositories,
}) => {
  const org = await organizations.create();
  await repositories.create({ org });

  const { status, body } = await api.owner.send('delete', '/orgs/{org}', { path: { org } });

  test.fail(true, 'docs/findings.md F-01: Gitea answers 500 with an empty message');
  // Any 4xx with a reason is a fix, the documentation does not name one.
  expect(String(status)).toMatch(/^4\d\d$/);
  expect(body).toHaveProperty('message', expect.stringMatching(/\S/));
});
