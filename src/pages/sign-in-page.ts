import type { Locator, Page } from '@playwright/test';
import { NavigationBar } from './navigation-bar.ts';

export class SignInPage {
  readonly navigationBar: NavigationBar;
  /** Gitea shows the error as plain text without a role, so tests check the text of this region. */
  readonly main: Locator;
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
    this.navigationBar = new NavigationBar(page);
    this.main = page.getByRole('main');
  }

  async goto(): Promise<void> {
    await this.#page.goto('/user/login');
  }

  async signIn(username: string, password: string): Promise<void> {
    await this.main.getByRole('textbox', { name: 'Username or Email Address' }).fill(username);
    await this.main.getByRole('textbox', { name: 'Password' }).fill(password);
    await this.main.getByRole('button', { name: 'Sign In', exact: true }).click();
  }
}
