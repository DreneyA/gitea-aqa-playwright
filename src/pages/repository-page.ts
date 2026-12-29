import type { Locator, Page } from '@playwright/test';

export class RepositoryPage {
  /** Title of the rendered README, which Gitea generates from the repository name. */
  readonly readmeTitle: Locator;

  constructor(page: Page) {
    this.readmeTitle = page.getByRole('main').getByRole('heading', { level: 1 });
  }
}
