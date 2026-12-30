import { accounts } from '../../../src/config/roles.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

test.use({ role: 'owner' });

test('a private organization is hidden from outsiders', async ({ api, app, organizations }) => {
  const org = organizations.reserve();

  await app.newOrganization.goto();
  await app.newOrganization.createPrivate(org);
  await expect(app.navigationBar.profileMenu).toBeVisible();

  await expect
    .poll(async () => (await api.owner.send('get', '/orgs/{org}', { path: { org } })).status)
    .toBe(200);
  const forOutsider = await api.outsider.send('get', '/orgs/{org}', { path: { org } });
  expect(forOutsider.status).toBe(404);
});

test(
  'a new team gives its member exactly the chosen access',
  { tag: '@smoke' },
  async ({ api, app, organizations, page, repositories }) => {
    const org = await organizations.create();
    const path = await repositories.create({ org });
    const { username } = accounts.reader;

    await app.newTeam.goto(org);
    await app.newTeam.createWithCodeAccess('developers');
    await expect(page).toHaveURL(`/org/${org}/teams/developers`);
    await app.team.addMember(username);
    await expect(app.team.member(username).first()).toBeVisible();

    const push = await api.reader.send('post', '/repos/{owner}/{repo}/contents/{filepath}', {
      path: { ...path, filepath: 'by-member.txt' },
      body: { content: '', message: 'Add' },
    });
    // The team may write code but only read issues.
    const label = await api.reader.send('post', '/repos/{owner}/{repo}/labels', {
      path,
      body: { name: 'new', color: '#00aabb' },
    });
    expect([push.status, label.status]).toEqual([201, 403]);
  },
);

test('the last owner cannot leave the organization', async ({ api, app, organizations }) => {
  const org = await organizations.create();

  await app.team.goto(org, 'owners');
  await app.team.leave();

  await expect(app.document).toContainText(
    "You cannot remove the last user from the 'owners' team",
  );
  const members = await api.owner.call('get', '/orgs/{org}/members', { path: { org } });
  expect(members.map(({ login }) => login)).toEqual([accounts.owner.username]);
});
