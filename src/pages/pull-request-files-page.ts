import type { Locator, Page } from '@playwright/test';
import type { RepositoryRef } from '../api/types.ts';

/** Files tab of a pull request with the review form. */
export class PullRequestFilesPage {
  /** Changed lines of the first file. */
  readonly diff: Locator;
  readonly approveButton: Locator;
  readonly requestChangesButton: Locator;
  readonly #page: Page;
  readonly #main: Locator;

  constructor(page: Page) {
    this.#page = page;
    this.#main = page.getByRole('main');
    this.diff = this.#main.getByRole('table').first();
    this.approveButton = page.getByRole('button', { name: 'Approve' });
    this.requestChangesButton = page.getByRole('button', { name: 'Request changes' });
  }

  async goto({ owner, repo }: RepositoryRef, index: number): Promise<void> {
    await this.#page.goto(`/${owner}/${repo}/pulls/${index}/files`);
  }

  async openReview(): Promise<void> {
    await this.#main.getByRole('button', { name: 'Review', exact: true }).click();
  }

  async approve(): Promise<void> {
    await this.openReview();
    await this.approveButton.click();
  }

  async requestChanges(reason: string): Promise<void> {
    await this.openReview();
    await this.#page.getByRole('textbox', { name: 'Review comment' }).fill(reason);
    await this.requestChangesButton.click();
  }

  async commentOnLine(code: string, text: string): Promise<void> {
    const line = this.#main.getByRole('row').filter({ hasText: code });
    await line.hover();
    await line.getByRole('button', { name: 'Add line comment' }).click();
    await this.#main.getByRole('textbox', { name: 'Leave a comment' }).fill(text);
    await this.#main.getByRole('button', { name: 'Add single comment' }).click();
  }
}
