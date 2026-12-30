// Responses are compared with the OpenAPI document of the running Gitea. Every known difference is
// listed next to its endpoint and explained in docs/contract-deviations.md. The comparison is exact:
// a new difference fails the test, and so does one that Gitea has fixed.
import type { ApiResult, GiteaClient } from '../../../src/api/client.ts';
import type { Contract } from '../../../src/api/contract.ts';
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

/** What a repository can be filled with, so that a list in the response is not empty. */
const parts = {
  collaborator: (owner: GiteaClient, path: RepositoryRef) =>
    owner.call('put', `${repo}/collaborators/{collaborator}`, {
      path: { ...path, collaborator: accounts.reader.username },
      body: { permission: 'read' },
    }),
  label: (owner: GiteaClient, path: RepositoryRef) =>
    owner.call('post', `${repo}/labels`, { path, body: { name: 'bug', color: '#ff0000' } }),
  milestone: (owner: GiteaClient, path: RepositoryRef) =>
    owner.call('post', `${repo}/milestones`, { path, body: { title: 'v1' } }),
  issue: (owner: GiteaClient, path: RepositoryRef) =>
    owner.call('post', `${repo}/issues`, { path, body: { title: 'Issue', body: 'Text' } }),
  comment: async (owner: GiteaClient, path: RepositoryRef) => {
    const { number = 0 } = await parts.issue(owner, path);
    return owner.call('post', `${repo}/issues/{index}/comments`, {
      path: { ...path, index: number },
      body: { body: 'Comment' },
    });
  },
  pull: async (owner: GiteaClient, path: RepositoryRef) => {
    await owner.call('post', `${repo}/contents/{filepath}`, {
      path: { ...path, filepath: 'new.txt' },
      body: { content: '', message: 'Add', branch: 'main', new_branch: 'feature' },
    });
    return owner.call('post', `${repo}/pulls`, {
      path,
      body: { title: 'Pull request', head: 'feature', base: 'main' },
    });
  },
  release: (owner: GiteaClient, path: RepositoryRef) =>
    owner.call('post', `${repo}/releases`, {
      path,
      body: { tag_name: 'v1', target_commitish: 'main' },
    }),
  hook: (owner: GiteaClient, path: RepositoryRef) =>
    owner.call('post', `${repo}/hooks`, {
      path,
      body: {
        type: 'gitea',
        active: false,
        config: { url: 'http://webhook-receiver:8080/', content_type: 'json' },
      },
    }),
  protection: (owner: GiteaClient, path: RepositoryRef) =>
    owner.call('post', `${repo}/branch_protections`, { path, body: { rule_name: 'main' } }),
};

interface CaseOptions<M extends Method, P extends PathFor<M>> {
  readonly status: number;
  /** Created in this order in a new repository. */
  readonly needs?: readonly (keyof typeof parts)[];
  readonly request: (ref: RepositoryRef) => RequestOptions<M, P>;
  readonly deviations?: readonly string[];
}

interface Case {
  readonly name: string;
  readonly status: number;
  readonly needs: readonly (keyof typeof parts)[];
  readonly deviations: readonly string[];
  readonly send: (client: GiteaClient, ref: RepositoryRef) => Promise<ApiResult<unknown>>;
  readonly compare: (contract: Contract, result: ApiResult<unknown>) => string[];
}

function endpoint<M extends Method, P extends PathFor<M>>(
  method: M,
  path: P,
  { status, needs = [], request, deviations = [] }: CaseOptions<M, P>,
): Case {
  return {
    name: `${method.toUpperCase()} ${path} returns ${status}`,
    status,
    needs,
    deviations: [...deviations].sort(),
    send: (client, ref) => client.send<M, P>(method, path, request(ref)),
    compare: (contract, result) => contract.deviations(method, path as never, result),
  };
}

const cases: readonly Case[] = [
  endpoint('get', '/user', { status: 200, request: () => ({}), deviations: [usernameAlias] }),
  endpoint('get', '/users/{username}', {
    status: 200,
    request: () => ({ path: { username } }),
    deviations: [usernameAlias],
  }),
  endpoint('get', '/repos/search', {
    status: 200,
    request: ({ repo: q }) => ({ query: { q } }),
    deviations: [...repositoryUrls, usernameAlias],
  }),
  endpoint('get', repo, {
    status: 200,
    request: (path) => ({ path }),
    deviations: [...repositoryUrls, usernameAlias],
  }),
  endpoint('get', `${repo}/branches`, {
    status: 200,
    needs: ['protection'],
    request: (path) => ({ path }),
    deviations: nulls('added', 'modified', 'removed', 'signer', 'status_check_contexts'),
  }),
  endpoint('get', `${repo}/commits`, {
    status: 200,
    request: (path) => ({ path }),
    deviations: [...nulls('signer'), usernameAlias],
  }),
  endpoint('get', `${repo}/contents/{filepath}`, {
    status: 200,
    request: (ref) => ({ path: { ...ref, filepath: 'README.md' } }),
    deviations: nulls('submodule_git_url', 'target'),
  }),
  endpoint('get', `${repo}/issues`, {
    status: 200,
    needs: ['issue', 'pull'],
    request: (path) => ({ path }),
    deviations: [...issueNulls, ...nulls('merged_at'), usernameAlias],
  }),
  endpoint('post', `${repo}/issues`, {
    status: 201,
    request: (path) => ({ path, body: { title: 'Issue' } }),
    deviations: [...issueNulls, usernameAlias],
  }),
  endpoint('get', `${repo}/issues/{index}/comments`, {
    status: 200,
    needs: ['comment'],
    request: (ref) => ({ path: { ...ref, index: 1 } }),
    deviations: ['empty: pull_request_url', usernameAlias],
  }),
  endpoint('get', `${repo}/labels`, {
    status: 200,
    needs: ['label'],
    request: (path) => ({ path }),
  }),
  endpoint('get', `${repo}/milestones`, {
    status: 200,
    needs: ['milestone'],
    request: (path) => ({ path }),
    deviations: nulls('closed_at', 'due_on'),
  }),
  endpoint('get', `${repo}/pulls`, {
    status: 200,
    needs: ['pull'],
    request: (path) => ({ path }),
    deviations: [
      ...repositoryUrls,
      ...pullNulls,
      ...nulls('assignees', 'requested_reviewers', 'requested_reviewers_teams'),
      usernameAlias,
    ],
  }),
  endpoint('get', `${repo}/pulls/{index}`, {
    status: 200,
    needs: ['pull'],
    request: (ref) => ({ path: { ...ref, index: 1 } }),
    deviations: [...repositoryUrls, ...pullNulls, usernameAlias],
  }),
  endpoint('get', `${repo}/releases`, {
    status: 200,
    needs: ['release'],
    request: (path) => ({ path }),
    deviations: [usernameAlias],
  }),
  endpoint('get', `${repo}/hooks`, { status: 200, needs: ['hook'], request: (path) => ({ path }) }),
  endpoint('get', `${repo}/collaborators`, {
    status: 200,
    needs: ['collaborator'],
    request: (path) => ({ path }),
    deviations: [usernameAlias],
  }),
  endpoint('get', `${repo}/branch_protections`, {
    status: 200,
    needs: ['protection'],
    request: (path) => ({ path }),
    deviations: nulls('status_check_contexts'),
  }),
  endpoint('post', `${repo}/transfer`, {
    status: 201,
    request: (path) => ({ path, body: { new_owner: accounts.writer.username } }),
    deviations: ['undocumented status: 201'],
  }),
  endpoint('get', repo, { status: 404, request: (ref) => ({ path: { ...ref, repo: 'missing' } }) }),
  endpoint('post', '/user/repos', {
    status: 409,
    request: (ref) => ({ body: { name: ref.repo } }),
  }),
  endpoint('post', `${repo}/issues`, {
    status: 422,
    request: (path) => ({ path, body: { title: '' } }),
  }),
];

for (const { name, status, needs, deviations, send, compare } of cases) {
  test(name, async ({ api, contract, repositories }) => {
    const ref = await repositories.create();
    for (const part of needs) await parts[part](api.owner, ref);

    const result = await send(api.owner, ref);

    expect(result.status).toBe(status);
    expect(result.body, 'an empty list has nothing to compare').not.toEqual([]);
    expect(compare(contract, result)).toEqual(deviations);
  });
}

test('GET /admin/users returns 403', async ({ connect, contract }) => {
  const owner = await connect(accounts.owner, ['read:admin']);

  const result = await owner.send('get', '/admin/users', {});

  expect(result.status).toBe(403);
  expect(contract.deviations('get', '/admin/users', result)).toEqual([]);
});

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
