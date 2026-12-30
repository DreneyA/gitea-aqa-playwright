import type { Page } from '@playwright/test';
import type { RepositoryRef } from '../api/types.ts';

export class RepositorySettingsPage {
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
  }

  async goto({ owner, repo }: RepositoryRef): Promise<void> {
    await this.#page.goto(`/${owner}/${repo}/settings`);
  }

  async makePublic(): Promise<void> {
    await this.#page.getByRole('main').getByRole('button', { name: 'Make Public' }).click();
    const dialog = this.#page.getByRole('dialog', { name: 'Visibility' });
    await dialog.getByRole('button', { name: 'Make Public' }).click();
  }

  /** Gitea asks for the full name, owner included. */
  async deleteRepository(confirmation: string): Promise<void> {
    await this.#page.getByRole('button', { name: 'Delete This Repository' }).click();
    const dialog = this.#page.getByRole('dialog', { name: 'Delete This Repository' });
    await dialog.getByRole('textbox', { name: 'Repository Name' }).fill(confirmation);
    await dialog.getByRole('button', { name: 'Delete Repository' }).click();
  }
}
