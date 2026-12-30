import type { Page } from '@playwright/test';

export class NewTeamPage {
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
  }

  async goto(org: string): Promise<void> {
    await this.#page.goto(`/org/${org}/teams/new`);
  }

  /** The team gets write access to code and read access to the rest, in all repositories. */
  async createWithCodeAccess(name: string): Promise<void> {
    await this.#page.getByRole('textbox', { name: 'Team Name' }).fill(name);
    await this.#page.getByRole('radio', { name: 'All repositories' }).check();
    const code = this.#page.getByRole('row', { name: /^Code / });
    await code.getByRole('radio', { name: 'Write' }).check();
    await this.#page.getByRole('button', { name: 'Create Team' }).click();
  }
}
