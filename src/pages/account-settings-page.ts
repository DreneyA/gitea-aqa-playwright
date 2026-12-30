import type { Locator, Page } from '@playwright/test';

export class AccountSettingsPage {
  readonly main: Locator;
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
    this.main = page.getByRole('main');
  }

  async goto(): Promise<void> {
    await this.#page.goto('/user/settings/account');
  }

  async changePassword(current: string, next: string): Promise<void> {
    await this.main.getByLabel('Current Password').fill(current);
    await this.main.getByLabel('New Password', { exact: true }).fill(next);
    await this.main.getByLabel('Confirm New Password').fill(next);
    await this.main.getByRole('button', { name: 'Update Password' }).click();
  }
}
