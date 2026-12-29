// Responses are compared with the OpenAPI document of the running Gitea. Every known difference is
// listed next to its endpoint and explained in docs/contract-deviations.md. The comparison is exact:
// a new difference fails the test, and so does one that Gitea has fixed.
import type { ApiResult, GiteaClient } from '../../../src/api/client.ts';
import type { Method, PathFor, RepositoryRef, RequestOptions } from '../../../src/api/types.ts';
import { accounts } from '../../../src/config/roles.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

const repo = '/repos/{owner}/{repo}';
const { username } = accounts.owner;

// Reasons are explained in docs/contract-deviations.md under the same headings.
const usernameAlias = 'undocumented: username';
const repositoryUrls = ['empty: avatar_url', 'empty: original_url', 'format: ssh_url'];
const nulls = (...fields: string[]) => fields.map((field) => `null: ${field}`);
const issueNulls = nulls(
  'assignee',
  'assignees',
  'closed_at',
  'due_date',
  'milestone',
  'projects',
  'pull_request',
);
const pullNulls = nulls(
  'assignee',
  'auto_merge',
  'closed_at',
  'due_date',
  'merge_commit_sha',
  'merged_at',
  'merged_by',
  'milestone',
);

interface Case {
  readonly name: string;
  readonly status: number;
  readonly deviations: readonly string[];
  readonly send: (client: GiteaClient, ref: RepositoryRef) => Promise<ApiResult<unknown>>;
  readonly compare: (
    contract: { deviations: (m: Method, p: never, r: ApiResult<unknown>) => string[] },
    result: ApiResult<unknown>,
  ) => string[];
}

function endpoint<M extends Method, P extends PathFor<M>>(
  method: M,
  path: P,
  status: number,
  options: (ref: RepositoryRef) => RequestOptions<M, P>,
  deviations: readonly string[] = [],
): Case {
  return {
    name: `${method.toUpperCase()} ${path} returns ${status}`,
    status,
    deviations,
    send: (client, ref) => client.send(method, path, options(ref)),
    compare: (contract, result) => contract.deviations(method, path as never, result),
  };
}

const cases: readonly Case[] = [
  endpoint('get', '/user', 200, () => ({}), [usernameAlias]),
  endpoint('get', '/users/{username}', 200, () => ({ path: { username } }), [usernameAlias]),
  endpoint('get', '/repos/search', 200, ({ repo: q }) => ({ query: { q } }), [
    ...repositoryUrls,
    usernameAlias,
  ]),
  endpoint('get', repo, 200, (path) => ({ path }), [...repositoryUrls, usernameAlias]),
  endpoint(
    'get',
    `${repo}/branches`,
    200,
    (path) => ({ path }),
    nulls('added', 'modified', 'removed', 'signer', 'status_check_contexts'),
  ),
  endpoint('get', `${repo}/commits`, 200, (path) => ({ path }), [
    ...nulls('signer'),
    usernameAlias,
  ]),
  endpoint(
    'get',
    `${repo}/contents/{filepath}`,
    200,
    (ref) => ({
      path: { ...ref, filepath: 'README.md' },
    }),
    nulls('submodule_git_url', 'target'),
  ),
  endpoint('get', `${repo}/issues`, 200, (path) => ({ path }), [
    ...issueNulls,
    ...nulls('merged_at'),
    usernameAlias,
  ]),
  endpoint('post', `${repo}/issues`, 201, (path) => ({ path, body: { title: 'Issue' } }), [
    ...issueNulls,
    usernameAlias,
  ]),
  endpoint(
    'get',
    `${repo}/issues/{index}/comments`,
    200,
    (ref) => ({
      path: { ...ref, index: 1 },
    }),
    ['empty: pull_request_url', usernameAlias],
  ),
  endpoint('get', `${repo}/labels`, 200, (path) => ({ path })),
  endpoint('get', `${repo}/milestones`, 200, (path) => ({ path }), nulls('closed_at', 'due_on')),
  endpoint('get', `${repo}/pulls`, 200, (path) => ({ path }), [
    ...repositoryUrls,
    ...pullNulls,
    ...nulls('assignees', 'requested_reviewers', 'requested_reviewers_teams'),
    usernameAlias,
  ]),
  endpoint('get', `${repo}/pulls/{index}`, 200, (ref) => ({ path: { ...ref, index: 2 } }), [
    ...repositoryUrls,
    ...pullNulls,
    usernameAlias,
  ]),
  endpoint('get', `${repo}/releases`, 200, (path) => ({ path }), [usernameAlias]),
  endpoint('get', `${repo}/hooks`, 200, (path) => ({ path })),
  endpoint('get', `${repo}/collaborators`, 200, (path) => ({ path }), [usernameAlias]),
  endpoint(
    'get',
    `${repo}/branch_protections`,
    200,
    (path) => ({ path }),
    nulls('status_check_contexts'),
  ),
  endpoint(
    'post',
    `${repo}/transfer`,
    201,
    (path) => ({
      path,
      body: { new_owner: accounts.writer.username },
    }),
    ['undocumented status: 201'],
  ),
  endpoint('get', '/admin/users', 403, () => ({})),
  endpoint('get', repo, 404, (ref) => ({ path: { ...ref, repo: 'missing' } })),
  endpoint('post', '/user/repos', 409, (ref) => ({ body: { name: ref.repo } })),
  endpoint('post', `${repo}/issues`, 422, (path) => ({ path, body: { title: '' } })),
];

async function fill(owner: GiteaClient, path: RepositoryRef): Promise<void> {
  await owner.call('post', `${repo}/labels`, { path, body: { name: 'bug', color: '#ff0000' } });
  await owner.call('post', `${repo}/milestones`, { path, body: { title: 'v1' } });
  await owner.call('post', `${repo}/issues`, { path, body: { title: 'Issue', body: 'Text' } });
  await owner.call('post', `${repo}/issues/{index}/comments`, {
    path: { ...path, index: 1 },
    body: { body: 'Comment' },
  });
  await owner.call('post', `${repo}/contents/{filepath}`, {
    path: { ...path, filepath: 'new.txt' },
    body: { content: '', message: 'Add', branch: 'main', new_branch: 'feature' },
  });
  await owner.call('post', `${repo}/pulls`, {
    path,
    body: { title: 'Pull request', head: 'feature', base: 'main' },
  });
  await owner.call('post', `${repo}/releases`, {
    path,
    body: { tag_name: 'v1', target_commitish: 'main' },
  });
  await owner.call('post', `${repo}/hooks`, {
    path,
    body: {
      type: 'gitea',
      active: false,
      config: { url: 'http://webhook-receiver:8080/', content_type: 'json' },
    },
  });
  await owner.call('post', `${repo}/branch_protections`, { path, body: { rule_name: 'main' } });
}

for (const { name, status, deviations, send, compare } of cases) {
  test(name, async ({ connect, contract, repositories }) => {
    const ref = await repositories.create({ collaborators: { reader: 'read' } });
    const owner = await connect(accounts.owner, [
      'write:admin',
      'write:issue',
      'write:repository',
      'write:user',
    ]);
    await fill(owner, ref);

    const result = await send(owner, ref);

    expect(result.status).toBe(status);
    expect(compare(contract, result)).toEqual([...deviations].sort());
  });
}

test('PATCH /repos/{owner}/{repo}/issues/{index} returns 403', async ({
  api,
  contract,
  repositories,
}) => {
  const ref = await repositories.create({ collaborators: { reader: 'read' } });
  await api.owner.call('post', `${repo}/issues`, { path: ref, body: { title: 'Issue' } });

  const result = await api.reader.send('patch', `${repo}/issues/{index}`, {
    path: { ...ref, index: 1 },
    body: { state: 'closed' },
  });

  expect(result.status).toBe(403);
  expect(contract.deviations('patch', `${repo}/issues/{index}`, result)).toEqual(['missing body']);
});
