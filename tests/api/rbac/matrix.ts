// The access matrix as data. README.md is generated from this file (npm run docs:update).
//
// Expected values follow https://docs.gitea.com/usage/access-control/permissions:
//   read   view, open issues, open and review pull requests
//   write  push, label, assign and close issues, merge, manage releases
//   admin  repository settings; only the owner deletes or transfers a repository
// Someone without access to a private repository or organization gets 404, so it stays hidden.
// A member with too few rights gets 403. Gitea's own exceptions:
//   - merging without permission returns 405 ("User not allowed to merge PR")
//   - a transfer that the new owner still has to accept returns 201 instead of 202
//   - locking an issue needs admin rights in the API, write access is enough in the UI
import type { ApiResult, GiteaClient } from '../../../src/api/client.ts';
import type { RepositoryRef } from '../../../src/api/types.ts';
import { accounts, type Role } from '../../../src/config/roles.ts';

export const roles = [
  'admin',
  'owner',
  'writer',
  'reader',
  'outsider',
  'anonymous',
] as const satisfies Role[];

export type Expected = Readonly<Record<Role, number>>;

/** One row, in the order of `roles`. */
const row = (...codes: [number, number, number, number, number, number]): Expected => ({
  admin: codes[0],
  owner: codes[1],
  writer: codes[2],
  reader: codes[3],
  outsider: codes[4],
  anonymous: codes[5],
});

/** What an action needs besides the repository. Anything else would only slow the tests down. */
export type Need = 'branch' | 'issue' | 'label' | 'pull';

export interface RepositoryTarget extends RepositoryRef {
  readonly issue: number;
  readonly pull: number;
  readonly label: number;
}

export interface Action<Target> {
  readonly name: string;
  readonly expected: Expected;
  readonly needs?: readonly Need[];
  /** Changes nothing, so all roles can share one target. */
  readonly readOnly?: true;
  readonly run: (client: GiteaClient, target: Target) => Promise<ApiResult<unknown>>;
}

const base = ({ owner, repo }: RepositoryRef) => ({ owner, repo });
const content = Buffer.from('content').toString('base64');

const repo = '/repos/{owner}/{repo}';

export const privateRepository: readonly Action<RepositoryTarget>[] = [
  {
    name: 'View the repository',
    expected: row(200, 200, 200, 200, 404, 404),
    readOnly: true,
    run: (client, target) => client.send('get', repo, { path: base(target) }),
  },
  {
    name: 'Read a file',
    expected: row(200, 200, 200, 200, 404, 404),
    readOnly: true,
    run: (client, target) =>
      client.send('get', `${repo}/contents/{filepath}`, {
        path: { ...base(target), filepath: 'README.md' },
      }),
  },
  {
    name: 'Create a file',
    expected: row(201, 201, 201, 403, 404, 404),
    run: (client, target) =>
      client.send('post', `${repo}/contents/{filepath}`, {
        path: { ...base(target), filepath: 'new.txt' },
        body: { content, message: 'Add a file' },
      }),
  },
  {
    name: 'Create a branch',
    expected: row(201, 201, 201, 403, 404, 404),
    run: (client, target) =>
      client.send('post', `${repo}/branches`, {
        path: base(target),
        body: { new_branch_name: 'new-branch' },
      }),
  },
  {
    name: 'Delete a branch',
    expected: row(204, 204, 204, 403, 404, 404),
    needs: ['branch'],
    run: (client, target) =>
      client.send('delete', `${repo}/branches/{branch}`, {
        path: { ...base(target), branch: 'feature' },
      }),
  },
  {
    name: 'List issues',
    expected: row(200, 200, 200, 200, 404, 404),
    readOnly: true,
    run: (client, target) => client.send('get', `${repo}/issues`, { path: base(target) }),
  },
  {
    name: 'Open an issue',
    expected: row(201, 201, 201, 201, 404, 404),
    run: (client, target) =>
      client.send('post', `${repo}/issues`, { path: base(target), body: { title: 'New issue' } }),
  },
  {
    name: 'Comment on an issue',
    expected: row(201, 201, 201, 201, 404, 404),
    needs: ['issue'],
    run: (client, target) =>
      client.send('post', `${repo}/issues/{index}/comments`, {
        path: { ...base(target), index: target.issue },
        body: { body: 'A comment' },
      }),
  },
  {
    name: "Close another user's issue",
    expected: row(201, 201, 201, 403, 404, 404),
    needs: ['issue'],
    run: (client, target) =>
      client.send('patch', `${repo}/issues/{index}`, {
        path: { ...base(target), index: target.issue },
        body: { state: 'closed' },
      }),
  },
  {
    name: 'Lock an issue',
    expected: row(204, 204, 403, 403, 404, 404),
    needs: ['issue'],
    run: (client, target) =>
      client.send('put', `${repo}/issues/{index}/lock`, {
        path: { ...base(target), index: target.issue },
        body: { lock_reason: 'resolved' },
      }),
  },
  {
    name: 'Delete an issue',
    expected: row(204, 204, 403, 403, 404, 404),
    needs: ['issue'],
    run: (client, target) =>
      client.send('delete', `${repo}/issues/{index}`, {
        path: { ...base(target), index: target.issue },
      }),
  },
  {
    name: 'Create a label',
    expected: row(201, 201, 201, 403, 404, 404),
    run: (client, target) =>
      client.send('post', `${repo}/labels`, {
        path: base(target),
        body: { name: 'new-label', color: '#00aabb' },
      }),
  },
  {
    name: 'Label an issue',
    expected: row(200, 200, 200, 403, 404, 404),
    needs: ['issue', 'label'],
    run: (client, target) =>
      client.send('post', `${repo}/issues/{index}/labels`, {
        path: { ...base(target), index: target.issue },
        body: { labels: [target.label] },
      }),
  },
  {
    name: 'Create a milestone',
    expected: row(201, 201, 201, 403, 404, 404),
    run: (client, target) =>
      client.send('post', `${repo}/milestones`, { path: base(target), body: { title: 'v1' } }),
  },
  {
    name: 'Open a pull request from a branch',
    expected: row(201, 201, 201, 403, 404, 404),
    needs: ['branch'],
    run: (client, target) =>
      client.send('post', `${repo}/pulls`, {
        path: base(target),
        body: { title: 'Second pull request', head: 'feature', base: 'main' },
      }),
  },
  {
    name: 'Review a pull request',
    expected: row(200, 200, 200, 200, 404, 404),
    needs: ['pull'],
    run: (client, target) =>
      client.send('post', `${repo}/pulls/{index}/reviews`, {
        path: { ...base(target), index: target.pull },
        body: { event: 'COMMENT', body: 'Looks fine' },
      }),
  },
  {
    name: 'Merge a pull request',
    expected: row(200, 200, 200, 405, 404, 404),
    needs: ['pull'],
    run: (client, target) =>
      client.send('post', `${repo}/pulls/{index}/merge`, {
        path: { ...base(target), index: target.pull },
        body: { do: 'merge' },
      }),
  },
  {
    name: 'Create a release',
    expected: row(201, 201, 201, 403, 404, 404),
    run: (client, target) =>
      client.send('post', `${repo}/releases`, {
        path: base(target),
        body: { tag_name: 'v1.0.0', target_commitish: 'main' },
      }),
  },
  {
    name: 'List collaborators',
    expected: row(200, 200, 200, 200, 404, 404),
    readOnly: true,
    run: (client, target) => client.send('get', `${repo}/collaborators`, { path: base(target) }),
  },
  {
    name: 'Add a collaborator',
    expected: row(204, 204, 403, 403, 404, 404),
    run: (client, target) =>
      client.send('put', `${repo}/collaborators/{collaborator}`, {
        path: { ...base(target), collaborator: accounts.outsider.username },
        body: { permission: 'admin' },
      }),
  },
  {
    name: 'List webhooks',
    expected: row(200, 200, 403, 403, 404, 404),
    readOnly: true,
    run: (client, target) => client.send('get', `${repo}/hooks`, { path: base(target) }),
  },
  {
    name: 'Create a webhook',
    expected: row(201, 201, 403, 403, 404, 404),
    run: (client, target) =>
      client.send('post', `${repo}/hooks`, {
        path: base(target),
        body: {
          type: 'gitea',
          active: false,
          events: ['push'],
          config: { url: 'http://webhook-receiver:8080/', content_type: 'json' },
        },
      }),
  },
  {
    name: 'List deploy keys',
    expected: row(200, 200, 403, 403, 404, 404),
    readOnly: true,
    run: (client, target) => client.send('get', `${repo}/keys`, { path: base(target) }),
  },
  {
    name: 'Protect a branch',
    expected: row(201, 201, 403, 403, 404, 404),
    run: (client, target) =>
      client.send('post', `${repo}/branch_protections`, {
        path: base(target),
        body: { rule_name: 'main', enable_push: false },
      }),
  },
  {
    name: 'Change repository settings',
    expected: row(200, 200, 403, 403, 404, 404),
    run: (client, target) =>
      client.send('patch', repo, { path: base(target), body: { private: false } }),
  },
  {
    name: 'Transfer the repository',
    expected: row(202, 201, 403, 403, 404, 404),
    run: (client, target) =>
      client.send('post', `${repo}/transfer`, {
        path: base(target),
        body: { new_owner: accounts.writer.username },
      }),
  },
  {
    name: 'Delete the repository',
    expected: row(204, 204, 403, 403, 404, 404),
    run: (client, target) => client.send('delete', repo, { path: base(target) }),
  },
];

/** In a public repository everyone reads, and a signed-in outsider may contribute. */
export const publicRepository: readonly Action<RepositoryTarget>[] = [
  {
    name: 'Read a file',
    expected: row(200, 200, 200, 200, 200, 200),
    readOnly: true,
    run: (client, target) =>
      client.send('get', `${repo}/contents/{filepath}`, {
        path: { ...base(target), filepath: 'README.md' },
      }),
  },
  {
    name: 'Open an issue',
    expected: row(201, 201, 201, 201, 201, 401),
    run: (client, target) =>
      client.send('post', `${repo}/issues`, { path: base(target), body: { title: 'New issue' } }),
  },
  {
    name: 'Create a file',
    expected: row(201, 201, 201, 403, 403, 401),
    run: (client, target) =>
      client.send('post', `${repo}/contents/{filepath}`, {
        path: { ...base(target), filepath: 'new.txt' },
        body: { content, message: 'Add a file' },
      }),
  },
  {
    name: 'Merge a pull request',
    expected: row(200, 200, 200, 405, 405, 401),
    needs: ['pull'],
    run: (client, target) =>
      client.send('post', `${repo}/pulls/{index}/merge`, {
        path: { ...base(target), index: target.pull },
        body: { do: 'merge' },
      }),
  },
  {
    name: 'List webhooks',
    expected: row(200, 200, 403, 403, 403, 401),
    readOnly: true,
    run: (client, target) => client.send('get', `${repo}/hooks`, { path: base(target) }),
  },
  {
    name: 'Delete the repository',
    expected: row(204, 204, 403, 403, 403, 401),
    run: (client, target) => client.send('delete', repo, { path: base(target) }),
  },
];

export interface OrganizationTarget {
  readonly org: string;
  /** A private team that the writer belongs to and the reader does not. */
  readonly writersTeam: number;
}

/** Private organization: the writer and the reader are members through teams. */
export const privateOrganization: readonly Action<OrganizationTarget>[] = [
  {
    name: 'View the organization',
    expected: row(200, 200, 200, 200, 404, 404),
    readOnly: true,
    run: (client, { org }) => client.send('get', '/orgs/{org}', { path: { org } }),
  },
  {
    name: 'List members',
    expected: row(200, 200, 200, 200, 404, 404),
    readOnly: true,
    run: (client, { org }) => client.send('get', '/orgs/{org}/members', { path: { org } }),
  },
  {
    name: 'View a private team',
    expected: row(200, 200, 200, 403, 404, 404),
    readOnly: true,
    run: (client, { writersTeam }) =>
      client.send('get', '/teams/{id}', { path: { id: writersTeam } }),
  },
  {
    name: 'Create a team',
    expected: row(201, 201, 403, 403, 404, 404),
    run: (client, { org }) =>
      client.send('post', '/orgs/{org}/teams', {
        path: { org },
        body: { name: 'new-team', permission: 'read', units_map: { 'repo.code': 'read' } },
      }),
  },
  {
    name: 'Add a team member',
    expected: row(204, 204, 403, 403, 404, 404),
    run: (client, { writersTeam }) =>
      client.send('put', '/teams/{id}/members/{username}', {
        path: { id: writersTeam, username: accounts.outsider.username },
      }),
  },
  {
    name: 'Create a repository',
    expected: row(201, 201, 403, 403, 404, 404),
    run: (client, { org }) =>
      client.send('post', '/orgs/{org}/repos', {
        path: { org },
        body: { name: 'team-repo', private: true },
      }),
  },
  {
    name: 'List webhooks',
    expected: row(200, 200, 403, 403, 404, 404),
    readOnly: true,
    run: (client, { org }) => client.send('get', '/orgs/{org}/hooks', { path: { org } }),
  },
  {
    name: 'Change organization settings',
    expected: row(200, 200, 403, 403, 404, 404),
    run: (client, { org }) =>
      client.send('patch', '/orgs/{org}', { path: { org }, body: { visibility: 'public' } }),
  },
  {
    name: 'Delete the organization',
    expected: row(204, 204, 403, 403, 404, 404),
    run: (client, { org }) => client.send('delete', '/orgs/{org}', { path: { org } }),
  },
];

export interface SiteTarget {
  readonly username: string;
}

/** Every role has a token with write:admin here, so only the role can cause a 403. */
export const siteAdministration: readonly Action<SiteTarget>[] = [
  {
    name: 'List users',
    expected: row(200, 403, 403, 403, 403, 401),
    readOnly: true,
    run: (client) => client.send('get', '/admin/users', {}),
  },
  {
    name: 'List email addresses',
    expected: row(200, 403, 403, 403, 403, 401),
    readOnly: true,
    run: (client) => client.send('get', '/admin/emails', {}),
  },
  {
    name: 'List organizations',
    expected: row(200, 403, 403, 403, 403, 401),
    readOnly: true,
    run: (client) => client.send('get', '/admin/orgs', {}),
  },
  {
    name: 'List system webhooks',
    expected: row(200, 403, 403, 403, 403, 401),
    readOnly: true,
    run: (client) => client.send('get', '/admin/hooks', {}),
  },
  {
    name: 'Make a user an admin',
    expected: row(200, 403, 403, 403, 403, 401),
    run: (client, { username }) =>
      client.send('patch', '/admin/users/{username}', {
        path: { username },
        body: { admin: true, source_id: 0 },
      }),
  },
  {
    name: 'Delete a user',
    expected: row(204, 403, 403, 403, 403, 401),
    run: (client, { username }) =>
      client.send('delete', '/admin/users/{username}', { path: { username } }),
  },
];
