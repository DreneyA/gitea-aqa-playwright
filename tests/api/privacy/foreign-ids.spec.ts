// IDOR: the attacker uses a repository they own and puts the id of someone else's object in the URL.
// The access check on the repository passes, so only the check "does this object belong to this
// repository" protects the data.
import type { ApiResult, GiteaClient } from '../../../src/api/client.ts';
import type { RepositoryRef } from '../../../src/api/types.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

const repo = '/repos/{owner}/{repo}';

interface ForeignObject {
  readonly name: string;
  readonly create: (owner: GiteaClient, path: RepositoryRef) => Promise<{ id?: number }>;
  readonly read: (
    client: GiteaClient,
    ref: RepositoryRef,
    id: number,
  ) => Promise<ApiResult<unknown>>;
  readonly change: (
    client: GiteaClient,
    ref: RepositoryRef,
    id: number,
  ) => Promise<ApiResult<unknown>>;
  readonly remove: (
    client: GiteaClient,
    ref: RepositoryRef,
    id: number,
  ) => Promise<ApiResult<unknown>>;
}

const objects: readonly ForeignObject[] = [
  {
    name: 'issue comment',
    create: async (owner, path) => {
      await owner.call('post', `${repo}/issues`, { path, body: { title: 'Issue' } });
      return owner.call('post', `${repo}/issues/{index}/comments`, {
        path: { ...path, index: 1 },
        body: { body: 'Confidential' },
      });
    },
    read: (client, ref, id) =>
      client.send('get', `${repo}/issues/comments/{id}`, { path: { ...ref, id } }),
    change: (client, ref, id) =>
      client.send('patch', `${repo}/issues/comments/{id}`, {
        path: { ...ref, id },
        body: { body: 'Changed' },
      }),
    remove: (client, ref, id) =>
      client.send('delete', `${repo}/issues/comments/{id}`, { path: { ...ref, id } }),
  },
  {
    name: 'webhook',
    create: (owner, path) =>
      owner.call('post', `${repo}/hooks`, {
        path,
        body: {
          type: 'gitea',
          active: false,
          config: { url: 'http://webhook-receiver:8080/', content_type: 'json' },
        },
      }),
    read: (client, ref, id) => client.send('get', `${repo}/hooks/{id}`, { path: { ...ref, id } }),
    change: (client, ref, id) =>
      client.send('patch', `${repo}/hooks/{id}`, { path: { ...ref, id }, body: { active: true } }),
    remove: (client, ref, id) =>
      client.send('delete', `${repo}/hooks/{id}`, { path: { ...ref, id } }),
  },
  {
    name: 'label',
    create: (owner, path) =>
      owner.call('post', `${repo}/labels`, { path, body: { name: 'secret', color: '#112233' } }),
    read: (client, ref, id) =>
      client.send('get', `${repo}/labels/{id}`, { path: { ...ref, id: String(id) } }),
    change: (client, ref, id) =>
      client.send('patch', `${repo}/labels/{id}`, {
        path: { ...ref, id: String(id) },
        body: { name: 'x' },
      }),
    remove: (client, ref, id) =>
      client.send('delete', `${repo}/labels/{id}`, { path: { ...ref, id: String(id) } }),
  },
  {
    name: 'milestone',
    create: (owner, path) =>
      owner.call('post', `${repo}/milestones`, { path, body: { title: 'Secret launch' } }),
    read: (client, ref, id) =>
      client.send('get', `${repo}/milestones/{id}`, { path: { ...ref, id: String(id) } }),
    change: (client, ref, id) =>
      client.send('patch', `${repo}/milestones/{id}`, {
        path: { ...ref, id: String(id) },
        body: { title: 'x' },
      }),
    remove: (client, ref, id) =>
      client.send('delete', `${repo}/milestones/{id}`, { path: { ...ref, id: String(id) } }),
  },
  {
    name: 'release',
    create: (owner, path) =>
      owner.call('post', `${repo}/releases`, {
        path,
        body: { tag_name: 'v1', target_commitish: 'main', name: 'Secret release' },
      }),
    read: (client, ref, id) =>
      client.send('get', `${repo}/releases/{id}`, { path: { ...ref, id } }),
    change: (client, ref, id) =>
      client.send('patch', `${repo}/releases/{id}`, { path: { ...ref, id }, body: { name: 'x' } }),
    remove: (client, ref, id) =>
      client.send('delete', `${repo}/releases/{id}`, { path: { ...ref, id } }),
  },
];

test.describe('Objects of another repository', () => {
  for (const { name, create, read, change, remove } of objects) {
    test(`a foreign ${name} cannot be read, changed or deleted by its id`, async ({
      api,
      repositories,
    }) => {
      const victim = await repositories.create();
      const attacker = await repositories.create({ as: 'outsider' });
      const { id = 0 } = await create(api.owner, victim);
      const before = await read(api.owner, victim, id);
      expect(before.status).toBe(200);

      const attempts = [
        await read(api.outsider, attacker, id),
        await change(api.outsider, attacker, id),
        await remove(api.outsider, attacker, id),
      ];

      expect(attempts.map(({ status }) => status)).toEqual([404, 404, 404]);
      expect(await read(api.owner, victim, id), 'the object is unchanged').toEqual(before);
    });
  }
});
