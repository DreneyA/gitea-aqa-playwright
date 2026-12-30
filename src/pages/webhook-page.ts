import type { Locator, Page } from '@playwright/test';
import type { RepositoryRef } from '../api/types.ts';

/** Settings of one webhook of a repository, with its latest deliveries. */
export class WebhookPage {
  /** One button per delivery, the latest first. Its name is the id that the receiver gets. */
  readonly deliveries: Locator;
  readonly #page: Page;
  readonly #delivery: Locator;

  constructor(page: Page) {
    this.#page = page;
    this.deliveries = page.getByRole('main').getByRole('button', { name: /^[0-9a-f-]{36}$/ });
    this.#delivery = page.getByRole('dialog');
  }

  async goto({ owner, repo }: RepositoryRef, hookId: number): Promise<void> {
    await this.#page.goto(`/${owner}/${repo}/settings/hooks/${hookId}`);
  }

  async sendAgain(deliveryId: string): Promise<void> {
    await this.deliveries.and(this.#page.getByRole('button', { name: deliveryId })).click();
    // Both buttons of the dialog are icons without a name: "close" and "send again".
    await this.#delivery.getByRole('button').nth(1).click();
  }
}
