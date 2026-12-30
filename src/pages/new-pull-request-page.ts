import type { Page } from '@playwright/test';
import type { RepositoryRef } from '../api/types.ts';

export class NewPullRequestPage {
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
  }

  /** Opens the comparison of a branch with main. */
  async goto({ owner, repo }: RepositoryRef, branch: string): Promise<void> {
    await this.#page.goto(`/${owner}/${repo}/compare/main...${branch}`);
  }

  async create(title: string): Promise<void> {
    await this.#page.getByRole('button', { name: 'New Pull Request' }).click();
    await this.#page.getByRole('textbox', { name: 'Title' }).fill(title);
    await this.#page.getByRole('button', { name: 'Create Pull Request' }).click();
  }
}
