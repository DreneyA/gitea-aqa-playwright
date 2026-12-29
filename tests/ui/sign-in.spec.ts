import { accounts } from '../../src/config/roles.ts';
import { expect, test } from '../../src/fixtures/index.ts';

test(
  'a wrong password shows an error and does not sign in',
  { tag: '@smoke' },
  async ({ page, signInPage }) => {
    await signInPage.goto();
    await signInPage.signIn(accounts.reader.username, 'not-the-password');

    await expect(signInPage.main).toContainText('Username or password is incorrect.');
    await expect(signInPage.navigationBar.signInLink).toBeVisible();

    await page.goto('/user/settings');
    await expect(page).toHaveURL(/\/user\/login/);
  },
);
