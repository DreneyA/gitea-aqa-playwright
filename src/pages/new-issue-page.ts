import type { Locator, Page } from '@playwright/test';
import type { RepositoryRef } from '../api/types.ts';

export class NewIssuePage {
  readonly submitButton: Locator;
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
    this.submitButton = page.getByRole('button', { name: 'Create Issue' });
  }

  async goto({ owner, repo }: RepositoryRef): Promise<void> {
    await this.#page.goto(`/${owner}/${repo}/issues/new`);
  }

  async fill(issue: { title: string; body: string }): Promise<void> {
    await this.#page.getByRole('textbox', { name: 'Title' }).fill(issue.title);
    await this.#page.getByRole('textbox', { name: 'Leave a comment' }).fill(issue.body);
  }

  async create(issue: { title: string; body: string }): Promise<void> {
    await this.fill(issue);
    await this.submitButton.click();
  }
}
