// Rights are stored in several tables: access for collaborators, team tables for teams. A row that
// is not updated leaves someone with rights they should no longer have.
import { accounts } from '../../../src/config/roles.ts';
import { accessMode, storedAccess, teamAccess } from '../../../src/db/queries.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

const repo = '/repos/{owner}/{repo}';
const { username } = accounts.reader;

test('collaborator rights follow every change', async ({ api, db, repositories }) => {
  const ref = await repositories.create({ collaborators: { reader: 'write' } });
  const { id = 0 } = await api.owner.call('get', repo, { path: ref });
  const collaborator = { path: { ...ref, collaborator: username } };
  expect(await storedAccess(db, id, username)).toBe(accessMode.write);

  await api.owner.call('put', `${repo}/collaborators/{collaborator}`, {
    ...collaborator,
    body: { permission: 'read' },
  });
  expect(await storedAccess(db, id, username)).toBe(accessMode.read);

  await api.owner.call('delete', `${repo}/collaborators/{collaborator}`, collaborator);
  expect(await storedAccess(db, id, username)).toBeNull();
});

test('team rights follow membership', async ({ api, db, organizations, repositories }) => {
  const org = await organizations.create();
  const team = await organizations.createTeam(org, { permission: 'write' });
  const ref = await repositories.create({ org });
  const { id = 0 } = await api.owner.call('get', repo, { path: ref });
  const member = { path: { id: team.id, username } };
  const state = async () => ({
    access: await teamAccess(db, id, username),
    status: (await api.reader.send('get', repo, { path: ref })).status,
  });
  expect(await state()).toEqual({ access: null, status: 404 });

  await api.owner.call('put', '/teams/{id}/members/{username}', member);
  expect(await state()).toEqual({ access: accessMode.write, status: 200 });

  await api.owner.call('delete', '/teams/{id}/members/{username}', member);
  expect(await state()).toEqual({ access: null, status: 404 });
});

test('team rights follow the repositories of the team', async ({
  api,
  db,
  organizations,
  repositories,
}) => {
  const org = await organizations.create();
  const team = await organizations.createTeam(org, {
    permission: 'read',
    members: ['reader'],
    allRepositories: false,
  });
  const ref = await repositories.create({ org });
  const { id = 0 } = await api.owner.call('get', repo, { path: ref });
  const teamRepository = { path: { id: team.id, org, repo: ref.repo } };
  const state = async () => ({
    access: await teamAccess(db, id, username),
    status: (await api.reader.send('get', repo, { path: ref })).status,
  });
  expect(await state()).toEqual({ access: null, status: 404 });

  await api.owner.call('put', '/teams/{id}/repos/{org}/{repo}', teamRepository);
  expect(await state()).toEqual({ access: accessMode.read, status: 200 });

  await api.owner.call('delete', '/teams/{id}/repos/{org}/{repo}', teamRepository);
  expect(await state()).toEqual({ access: null, status: 404 });
});

test('leaving one team keeps the rights given by another', async ({
  api,
  db,
  organizations,
  repositories,
}) => {
  const org = await organizations.create();
  const writers = await organizations.createTeam(org, { permission: 'write', members: ['reader'] });
  await organizations.createTeam(org, { permission: 'read', members: ['reader'] });
  const ref = await repositories.create({ org });
  const { id = 0 } = await api.owner.call('get', repo, { path: ref });
  expect(await teamAccess(db, id, username)).toBe(accessMode.write);

  await api.owner.call('delete', '/teams/{id}/members/{username}', {
    path: { id: writers.id, username },
  });

  expect(await teamAccess(db, id, username)).toBe(accessMode.read);
});

test('a member who leaves the team loses their issue assignments and watches', async ({
  api,
  db,
  organizations,
  repositories,
}) => {
  const org = await organizations.create();
  const team = await organizations.createTeam(org, { permission: 'write', members: ['reader'] });
  const ref = await repositories.create({ org });
  const { id = 0 } = await api.owner.call('get', repo, { path: ref });
  await api.reader.call('put', `${repo}/subscription`, { path: ref });
  await api.owner.call('post', `${repo}/issues`, {
    path: ref,
    body: { title: 'Issue', assignees: [username] },
  });
  const links = async () => {
    const [row] = await db.rows(
      `SELECT (SELECT count(*) FROM issue_assignees a JOIN issue i ON i.id = a.issue_id
               WHERE i.repo_id = $1 AND a.assignee_id = u.id) AS assignments,
              (SELECT count(*) FROM watch WHERE repo_id = $1 AND user_id = u.id) AS watches
       FROM "user" u WHERE lower_name = lower($2)`,
      [id, username],
    );
    return row;
  };
  expect(await links()).toEqual({ assignments: 1, watches: 1 });

  await api.owner.call('delete', '/teams/{id}/members/{username}', {
    path: { id: team.id, username },
  });

  expect(await links()).toEqual({ assignments: 0, watches: 0 });
});

test('a transfer changes the owner and keeps the collaborators', async ({
  api,
  connect,
  db,
  repositories,
  users,
}) => {
  const newOwner = await users.create();
  const ref = await repositories.create({ collaborators: { reader: 'read' } });
  const { id = 0 } = await api.owner.call('get', repo, { path: ref });

  // A site admin transfers directly, without the consent of the new owner.
  await api.admin.call('post', `${repo}/transfer`, {
    path: ref,
    body: { new_owner: newOwner.username },
  });

  const [row] = await db.rows<{ owner_id: number; owner_name: string }>(
    'SELECT owner_id, owner_name FROM repository WHERE id = $1',
    [id],
  );
  expect(row).toEqual({ owner_id: newOwner.id, owner_name: newOwner.username });
  expect(await storedAccess(db, id, username)).toBe(accessMode.read);

  const moved = { owner: newOwner.username, repo: ref.repo };
  const newOwnerClient = await connect(newOwner, ['write:repository']);
  const forNewOwner = await newOwnerClient.send('get', repo, { path: moved });
  const forOldOwner = await api.owner.send('get', repo, { path: moved });
  expect([forNewOwner.status, forOldOwner.status]).toEqual([200, 404]);
});
