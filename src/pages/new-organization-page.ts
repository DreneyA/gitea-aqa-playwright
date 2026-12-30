import type { Page } from '@playwright/test';

export class NewOrganizationPage {
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
  }

  async goto(): Promise<void> {
    await this.#page.goto('/org/create');
  }

  async createPrivate(name: string): Promise<void> {
    await this.#page.getByRole('textbox', { name: 'Organization Name' }).fill(name);
    await this.#page.getByRole('radio', { name: /^Private/ }).check();
    await this.#page.getByRole('button', { name: 'Create Organization' }).click();
  }
}
