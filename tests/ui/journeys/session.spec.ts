import { accounts } from '../../../src/config/roles.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

test(
  'a wrong password shows an error and does not sign in',
  { tag: '@smoke' },
  async ({ app, page }) => {
    await app.signIn.goto();
    await app.signIn.signIn(accounts.reader.username, 'not-the-password');

    await expect(app.signIn.main).toContainText('Username or password is incorrect.');
    await expect(app.navigationBar.signInLink).toBeVisible();

    await page.goto('/user/settings');
    await expect(page).toHaveURL(/\/user\/login/);
  },
);

test('a new user registers and is signed in', { tag: '@smoke' }, async ({ api, app, users }) => {
  const user = users.reserve();

  await app.signUp.goto();
  await app.signUp.register(user);

  await expect(app.navigationBar.profileMenu).toBeVisible();
  const created = await api.admin.call('get', '/users/{username}', {
    path: { username: user.username },
  });
  expect(created).toMatchObject({ login: user.username, email: user.email, is_admin: false });
});

test('a taken username is refused', async ({ api, app, users }) => {
  const existing = await users.create();
  const newcomer = { ...users.reserve(), username: existing.username };

  await app.signUp.goto();
  await app.signUp.register(newcomer);

  await expect(app.signUp.main).toContainText('The username is already taken.');
  const found = await api.admin.call('get', '/users/search', { query: { q: newcomer.email } });
  expect(found.data).toEqual([]);
});

test('a visitor returns to the requested page after signing in', async ({ app, page, users }) => {
  const user = await users.create();

  await page.goto('/user/settings/account');
  await app.signIn.signIn(user.username, user.password);

  await expect(page).toHaveURL('/user/settings/account');
});

for (const [form, target] of [
  ['an absolute address', 'https://example.com/'],
  ['an address without a protocol', '//example.com/'],
  ['an address with a backslash', '/\\example.com/'],
] as const) {
  test(`sign-in does not leave the site through ${form}`, async ({ app, page, users }) => {
    const user = await users.create();
    // If the protection breaks, the browser must still not leave the stand.
    await page.route(/example\.com\/$/, (route) => route.abort());

    await app.signIn.goto(target);
    await app.signIn.signIn(user.username, user.password);

    await expect(app.navigationBar.profileMenu).toBeVisible();
    await expect(page).toHaveURL('/');
  });
}

test('sign-out ends the session on the server', async ({ openAs, page, users }) => {
  const user = await openAs(await users.create());
  const cookies = await user.page.context().cookies();
  const session = cookies.filter(({ name }) => name === 'gitea_session');
  expect(session).toHaveLength(1);

  await user.navigationBar.signOut();
  await expect(user.navigationBar.signInLink).toBeVisible();

  // Someone who copied the session before the sign-out must not get in.
  await page.context().addCookies(session);
  await page.goto('/user/settings');
  await expect(page).toHaveURL(/\/user\/login/);
});

test('a password change signs out the other sessions', async ({ openAs, users }) => {
  const user = await users.create();
  const current = await openAs(user);
  const other = await openAs(user);

  await current.accountSettings.goto();
  await current.accountSettings.changePassword(user.password, `${user.password}-new`);
  await expect(current.accountSettings.main).toContainText('Your password has been updated.');

  await other.page.goto('/user/settings');
  await expect(other.page).toHaveURL(/\/user\/login/);
  await current.page.goto('/user/settings');
  await expect(current.page).toHaveURL('/user/settings');
});
