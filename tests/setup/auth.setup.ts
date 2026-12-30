import { accountRoles, accounts, storageStatePath } from '../../src/config/roles.ts';
import { expect, test as setup } from '../../src/fixtures/index.ts';

for (const role of accountRoles) {
  setup(`sign in as ${role}`, async ({ app, page }) => {
    const { username, password } = accounts[role];
    await app.signIn.goto();
    await app.signIn.signIn(username, password);
    await expect(app.navigationBar.profileMenu).toBeVisible();
    await page.context().storageState({ path: storageStatePath(role) });
  });
}
