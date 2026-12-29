import type { Locator, Page } from '@playwright/test';

export class IssuePage {
  readonly title: Locator;
  readonly #main: Locator;

  constructor(page: Page) {
    this.#main = page.getByRole('main');
    this.title = this.#main.getByRole('heading', { level: 1 });
  }

  paragraph(text: string): Locator {
    return this.#main.getByRole('paragraph').filter({ hasText: text });
  }
}
