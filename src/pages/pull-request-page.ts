import type { Locator, Page } from '@playwright/test';
import type { RepositoryRef } from '../api/types.ts';

/** Conversation tab of a pull request with the merge box. */
export class PullRequestPage {
  readonly main: Locator;
  readonly title: Locator;
  /** Present only if the pull request can be merged now, or disabled for a draft. */
  readonly mergeButton: Locator;
  readonly confirmMergeButton: Locator;
  readonly bypassCheckbox: Locator;
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
    this.main = page.getByRole('main');
    this.title = this.main.getByRole('heading', { level: 1 });
    this.mergeButton = this.main.getByRole('button', { name: 'Create merge commit' });
    this.confirmMergeButton = this.main.getByRole('button', { name: /^Confirm merge/ });
    this.bypassCheckbox = this.main.getByRole('checkbox', { name: /bypass rules/ });
  }

  async goto({ owner, repo }: RepositoryRef, index: number): Promise<void> {
    await this.#page.goto(`/${owner}/${repo}/pulls/${index}`);
  }

  /** Headings of the merge box say what blocks or allows the merge. */
  status(name: string): Locator {
    return this.main.getByRole('heading', { level: 3, name });
  }

  async merge(): Promise<void> {
    await this.mergeButton.click();
    await this.confirmMergeButton.click();
  }

  async convertToDraft(): Promise<void> {
    await this.main.getByRole('button', { name: 'Convert to draft' }).click();
  }
}
