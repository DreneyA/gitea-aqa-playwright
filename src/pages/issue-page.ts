import type { Locator, Page } from '@playwright/test';
import type { RepositoryRef } from '../api/types.ts';

/** Conversation of an issue. */
export class IssuePage {
  readonly title: Locator;
  /** Rendered texts: the description first, then the comments. */
  readonly texts: Locator;
  readonly commentButton: Locator;
  readonly closeButton: Locator;
  readonly reopenButton: Locator;
  readonly #page: Page;
  readonly #main: Locator;

  constructor(page: Page) {
    this.#page = page;
    this.#main = page.getByRole('main');
    this.title = this.#main.getByRole('heading', { level: 1 });
    this.texts = this.#main.getByRole('article');
    this.commentButton = this.#main.getByRole('button', { name: 'Comment', exact: true });
    this.closeButton = this.#main.getByRole('button', { name: 'Close Issue' });
    this.reopenButton = this.#main.getByRole('button', { name: 'Reopen Issue' });
  }

  async goto({ owner, repo }: RepositoryRef, index: number): Promise<void> {
    await this.#page.goto(`/${owner}/${repo}/issues/${index}`);
  }

  paragraph(text: string): Locator {
    return this.#main.getByRole('paragraph').filter({ hasText: text });
  }

  label(name: string): Locator {
    return this.#main.getByRole('link', { name, exact: true });
  }

  attachment(name: string): Locator {
    return this.#main.getByRole('link', { name, exact: true });
  }

  async fillComment(text: string): Promise<void> {
    await this.#main.getByRole('textbox', { name: 'Leave a comment' }).fill(text);
  }

  async addLabel(name: string): Promise<void> {
    const labels = this.#main.getByRole('combobox', { name: 'Labels' });
    await labels.click();
    await this.#main.getByRole('option', { name }).click();
    // The choice is sent when the list closes.
    await this.#page.keyboard.press('Escape');
  }

  async startEditingDescription(): Promise<void> {
    await this.#main.getByRole('heading', { level: 3 }).first().getByRole('menu').click();
    await this.#main.getByRole('menuitem', { name: 'Edit' }).click();
  }

  async saveDescription(text: string): Promise<void> {
    // The editor has no accessible name. It is the first text box after the edit mode is on.
    await this.#main.getByRole('textbox').first().fill(text);
    await this.#main.getByRole('button', { name: 'Save' }).click();
  }
}
