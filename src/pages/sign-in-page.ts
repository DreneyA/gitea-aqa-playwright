import type { Locator, Page } from '@playwright/test';

export class SignInPage {
  /** Gitea shows the error as plain text without a role, so tests check the text of this region. */
  readonly main: Locator;
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
    this.main = page.getByRole('main');
  }

  /** @param redirectTo where Gitea should go after the sign-in */
  async goto(redirectTo?: string): Promise<void> {
    const query = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : '';
    await this.#page.goto(`/user/login${query}`);
  }

  async signIn(username: string, password: string): Promise<void> {
    await this.main.getByRole('textbox', { name: 'Username or Email Address' }).fill(username);
    await this.main.getByLabel('Password').fill(password);
    await this.main.getByRole('button', { name: 'Sign In', exact: true }).click();
  }
}
