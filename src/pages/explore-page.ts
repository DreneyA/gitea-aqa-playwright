import type { Locator, Page } from '@playwright/test';
import type { RepositoryRef } from '../api/types.ts';

export class ExplorePage {
  readonly main: Locator;
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
    this.main = page.getByRole('main');
  }

  async goto(): Promise<void> {
    await this.#page.goto('/explore/repos');
  }

  repository({ repo }: RepositoryRef): Locator {
    return this.main.getByRole('link', { name: repo });
  }

  async search(text: string): Promise<void> {
    await this.main.getByRole('searchbox').fill(text);
    await this.main.getByRole('button', { name: 'Search…' }).click();
  }
}
