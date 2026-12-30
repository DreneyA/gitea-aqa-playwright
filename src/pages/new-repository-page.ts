import type { Locator, Page } from '@playwright/test';

export class NewRepositoryPage {
  readonly submitButton: Locator;
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
    this.submitButton = page.getByRole('button', { name: 'Create Repository' });
  }

  async goto(): Promise<void> {
    await this.#page.goto('/repo/create');
  }

  async fillPrivate(name: string): Promise<void> {
    await this.#page.getByRole('textbox', { name: 'Repository Name' }).fill(name);
    await this.#page.getByRole('checkbox', { name: 'Make repository private' }).check();
    await this.#page.getByRole('checkbox', { name: 'Initialize Repository' }).check();
  }

  async createPrivate(name: string): Promise<void> {
    await this.fillPrivate(name);
    await this.submitButton.click();
  }
}
