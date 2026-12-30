import type { Locator, Page } from '@playwright/test';
import type { RepositoryRef } from '../api/types.ts';

export class RepositoryPage {
  /** Title of the rendered README, which Gitea generates from the repository name. */
  readonly readmeTitle: Locator;
  readonly settingsLink: Locator;
  readonly #page: Page;
  readonly #main: Locator;

  constructor(page: Page) {
    this.#page = page;
    this.#main = page.getByRole('main');
    this.readmeTitle = this.#main.getByRole('heading', { level: 1 });
    // Gitea sometimes shows "Set tings", see docs/findings.md F-14. With the exact name, a test that the link is
    // absent would pass while the link is on the page.
    this.settingsLink = this.#main.getByRole('link', { name: /^S ?e ?t ?t ?i ?n ?g ?s$/ });
  }

  async goto({ owner, repo }: RepositoryRef): Promise<void> {
    await this.#page.goto(`/${owner}/${repo}`);
  }

  file(name: string): Locator {
    return this.#main.getByRole('link', { name, exact: true });
  }
}
