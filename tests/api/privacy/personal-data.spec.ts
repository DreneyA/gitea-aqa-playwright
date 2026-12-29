import { openClient } from '../../../src/api/session.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

test('a hidden email address is shown to nobody else', async ({ api, connect, users }) => {
  const user = await users.create();
  const client = await connect(user, ['write:user']);
  const profile = { path: { username: user.username } };
  const visible = await api.outsider.call('get', '/users/{username}', profile);
  expect(visible.email, 'signed-in users see the address by default').toBe(user.email);

  await client.call('patch', '/user/settings', { body: { hide_email: true } });

  const search = { query: { q: user.username } };
  const responses = [
    await api.outsider.call('get', '/users/{username}', profile),
    await api.anonymous.call('get', '/users/{username}', profile),
    await api.outsider.call('get', '/users/search', search),
  ];
  expect(JSON.stringify(responses)).toContain(user.username);
  expect(JSON.stringify(responses)).not.toContain(user.email);
});

test('a hidden email address cannot be confirmed through user search', async ({
  api,
  connect,
  users,
}) => {
  const user = await users.create();
  const client = await connect(user, ['write:user']);
  const before = await api.outsider.call('get', '/users/search', { query: { q: user.email } });
  expect(before.data, 'a visible address is searchable').toHaveLength(1);

  await client.call('patch', '/user/settings', { body: { hide_email: true } });
  const byName = await api.outsider.call('get', '/users/search', { query: { q: user.username } });
  const byEmail = await api.outsider.call('get', '/users/search', { query: { q: user.email } });

  expect(byName.data).toHaveLength(1);
  expect(byEmail.data).toEqual([]);
});

test('a private user looks like a missing one', async ({ api, connect, users }) => {
  const user = await users.create();
  const missing = users.reserve();
  await api.admin.call('patch', '/admin/users/{username}', {
    path: { username: user.username },
    body: { source_id: 0, visibility: 'private' },
  });
  const self = await connect(user, ['read:user']);

  const forSelf = await self.send('get', '/user', {});
  const forOutsider = await api.outsider.send('get', '/users/{username}', {
    path: { username: user.username },
  });
  const forMissing = await api.outsider.send('get', '/users/{username}', {
    path: { username: missing.username },
  });

  expect(forSelf.status).toBe(200);
  expect(forOutsider.status).toBe(404);
  expect(forOutsider).toEqual(forMissing);
});

test('tokens are listed without their value, and only for their owner', async ({
  connect,
  users,
}) => {
  const user = await users.create();
  const attacker = await users.create();
  await connect(user, ['read:user']);
  // Gitea accepts only a password for this endpoint, a token would get 401 from everyone.
  const asUser = await openClient({ kind: 'basic', ...user });
  const asAttacker = await openClient({ kind: 'basic', ...attacker });
  const path = { username: user.username };

  const forUser = await asUser.call('get', '/users/{username}/tokens', { path });
  const forAttacker = await asAttacker.send('get', '/users/{username}/tokens', { path });

  expect(forUser).toHaveLength(1);
  expect(forUser[0]?.sha1).toBe('');
  expect(forAttacker.status).toBe(403);
});

test('a webhook secret is never returned', async ({ api, repositories }) => {
  const path = await repositories.create();
  const secret = 'webhook-secret-value';

  const created = await api.owner.call('post', '/repos/{owner}/{repo}/hooks', {
    path,
    body: {
      type: 'gitea',
      active: false,
      config: { url: 'http://webhook-receiver:8080/', content_type: 'json', secret },
    },
  });
  const listed = await api.owner.call('get', '/repos/{owner}/{repo}/hooks', { path });

  expect(listed).toHaveLength(1);
  expect(JSON.stringify([created, listed])).not.toContain(secret);
});

test('an attachment of a private issue opens only for members', async ({ api, repositories }) => {
  const ref = await repositories.create({ collaborators: { reader: 'read' } });
  await api.owner.call('post', '/repos/{owner}/{repo}/issues', {
    path: ref,
    body: { title: 'Issue' },
  });
  const { body } = await api.owner.attach(
    { ...ref, index: 1 },
    { name: 'plan.txt', mimeType: 'text/plain', buffer: Buffer.from('Confidential') },
  );
  const url = (body as { browser_download_url: string }).browser_download_url;

  expect(await api.reader.statusOf(url)).toBe(200);
  expect(await api.outsider.statusOf(url)).toBe(404);
  expect(await api.anonymous.statusOf(url)).toBe(404);
});
