// Direct access is checked elsewhere. Here the private object must not appear in lists, search and
// feeds. Every test first shows that someone with access does find it: an empty list proves nothing.
import { expect, test } from '../../../src/fixtures/index.ts';

test('repository search', async ({ api, repositories }) => {
  const { repo } = await repositories.create({ collaborators: { reader: 'read' } });
  const search = { query: { q: repo } };

  const forReader = await api.reader.call('get', '/repos/search', search);
  const forOutsider = await api.outsider.call('get', '/repos/search', search);
  const forAnonymous = await api.anonymous.call('get', '/repos/search', search);

  expect(forReader.data?.map(({ name }) => name)).toEqual([repo]);
  expect(forOutsider.data).toEqual([]);
  expect(forAnonymous.data).toEqual([]);
});

test("a user's repository list", async ({ api, connect, users }) => {
  const user = await users.create();
  const client = await connect(user, ['write:repository', 'write:user']);
  await client.call('post', '/user/repos', { body: { name: 'hidden', private: true } });
  await client.call('post', '/user/repos', { body: { name: 'visible', private: false } });
  const list = { path: { username: user.username } };

  const forUser = await client.call('get', '/users/{username}/repos', list);
  const forOutsider = await api.outsider.call('get', '/users/{username}/repos', list);

  expect(forUser.map(({ name }) => name).sort()).toEqual(['hidden', 'visible']);
  expect(forOutsider.map(({ name }) => name)).toEqual(['visible']);
});

test('issue search', async ({ api, repositories }) => {
  const ref = await repositories.create({ collaborators: { reader: 'read' } });
  // The repository name is unique, so it serves as the search word.
  await api.owner.call('post', '/repos/{owner}/{repo}/issues', {
    path: ref,
    body: { title: ref.repo },
  });
  const titles = async (client: typeof api.reader) => {
    const found = await client.call('get', '/repos/issues/search', { query: { q: ref.repo } });
    return found.map(({ title }) => title);
  };

  // The index is filled in the background.
  await expect.poll(() => titles(api.reader)).toEqual([ref.repo]);
  expect(await titles(api.outsider)).toEqual([]);
  expect(await titles(api.anonymous)).toEqual([]);
});

test("a user's activity feed", async ({ api, connect, users }) => {
  const user = await users.create();
  const client = await connect(user, ['write:repository', 'write:user']);
  await client.call('post', '/user/repos', { body: { name: 'hidden', private: true } });
  await client.call('post', '/user/repos', { body: { name: 'visible', private: false } });
  const feed = async (observer: typeof client) => {
    const events = await observer.call('get', '/users/{username}/activities/feeds', {
      path: { username: user.username },
    });
    return events.map((event) => event.repo?.name).sort();
  };

  await expect.poll(() => feed(client)).toEqual(['hidden', 'visible']);
  expect(await feed(api.outsider)).toEqual(['visible']);
  expect(await feed(api.anonymous)).toEqual(['visible']);
});

test("a private organization in a member's profile", async ({
  api,
  connect,
  organizations,
  users,
}) => {
  const member = await users.create();
  const client = await connect(member, ['write:organization', 'write:user']);
  const hidden = await organizations.create('private');
  const visible = await organizations.create('public');
  for (const org of [hidden, visible]) {
    const team = await organizations.createTeam(org, { permission: 'read' });
    const path = { username: member.username };
    await api.owner.call('put', '/teams/{id}/members/{username}', {
      path: { ...path, id: team.id },
    });
    // Membership is hidden by default, which would hide both organizations from the profile.
    await client.call('put', '/orgs/{org}/public_members/{username}', { path: { ...path, org } });
  }
  const list = { path: { username: member.username } };

  const forMember = await client.call('get', '/users/{username}/orgs', list);
  const forOutsider = await api.outsider.call('get', '/users/{username}/orgs', list);

  expect(forMember.map(({ name }) => name).sort()).toEqual([hidden, visible].sort());
  expect(forOutsider.map(({ name }) => name)).toEqual([visible]);
});

test('stars and watches after a repository becomes private', async ({
  api,
  connect,
  repositories,
  users,
}) => {
  const fan = await users.create();
  const fanClient = await connect(fan, ['write:repository', 'write:user']);
  const ref = await repositories.create({ private: false });
  await fanClient.call('put', '/user/starred/{owner}/{repo}', { path: ref });
  await fanClient.call('put', '/repos/{owner}/{repo}/subscription', { path: ref });
  const lists = async () => {
    const starred = await fanClient.call('get', '/user/starred', {});
    const watched = await fanClient.call('get', '/user/subscriptions', {});
    return [starred.map(({ name }) => name), watched.map(({ name }) => name)];
  };
  expect(await lists()).toEqual([[ref.repo], [ref.repo]]);

  await api.owner.call('patch', '/repos/{owner}/{repo}', { path: ref, body: { private: true } });

  expect(await lists()).toEqual([[], []]);
});
