import type { Locator, Page } from '@playwright/test';
import type { RepositoryRef } from '../api/types.ts';

export class IssueListPage {
  readonly #page: Page;
  readonly #main: Locator;

  constructor(page: Page) {
    this.#page = page;
    this.#main = page.getByRole('main');
  }

  async goto({ owner, repo }: RepositoryRef): Promise<void> {
    await this.#page.goto(`/${owner}/${repo}/issues`);
  }

  issue(title: string): Locator {
    return this.#main.getByRole('link', { name: title, exact: true });
  }

  async showClosed(): Promise<void> {
    await this.#main.getByRole('link', { name: /^\d+ Closed$/ }).click();
  }

  async search(text: string): Promise<void> {
    await this.#main.getByRole('searchbox').fill(text);
    await this.#main.getByRole('searchbox').press('Enter');
  }
}
