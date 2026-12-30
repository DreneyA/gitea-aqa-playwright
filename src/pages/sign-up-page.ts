import type { Locator, Page } from '@playwright/test';

export class SignUpPage {
  readonly main: Locator;
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
    this.main = page.getByRole('main');
  }

  async goto(): Promise<void> {
    await this.#page.goto('/user/sign_up');
  }

  async register(user: { username: string; email: string; password: string }): Promise<void> {
    await this.main.getByRole('textbox', { name: 'Username' }).fill(user.username);
    await this.main.getByRole('textbox', { name: 'Email Address' }).fill(user.email);
    await this.main.getByLabel(/^Password/).fill(user.password);
    await this.main.getByLabel('Confirm Password').fill(user.password);
    await this.main.getByRole('button', { name: 'Register Account' }).click();
  }
}
