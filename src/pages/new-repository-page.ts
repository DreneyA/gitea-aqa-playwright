import type { Page } from '@playwright/test';

export class NewRepositoryPage {
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
  }

  async goto(): Promise<void> {
    await this.#page.goto('/repo/create');
  }

  async createPrivate(name: string): Promise<void> {
    await this.#page.getByRole('textbox', { name: 'Repository Name' }).fill(name);
    await this.#page.getByRole('checkbox', { name: 'Make repository private' }).check();
    await this.#page.getByRole('checkbox', { name: 'Initialize Repository' }).check();
    await this.#page.getByRole('button', { name: 'Create Repository' }).click();
  }
}
