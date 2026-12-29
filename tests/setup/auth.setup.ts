import { accountRoles, accounts, storageStatePath } from '../../src/config/roles.ts';
import { expect, test as setup } from '../../src/fixtures/index.ts';

for (const role of accountRoles) {
  setup(`sign in as ${role}`, async ({ page, signInPage }) => {
    const { username, password } = accounts[role];
    await signInPage.goto();
    await signInPage.signIn(username, password);
    await expect(signInPage.navigationBar.profileMenu).toBeVisible();
    await page.context().storageState({ path: storageStatePath(role) });
  });
}
