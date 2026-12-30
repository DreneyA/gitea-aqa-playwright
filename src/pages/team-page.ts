import type { Locator, Page } from '@playwright/test';

export class TeamPage {
  readonly main: Locator;
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
    this.main = page.getByRole('main');
  }

  async goto(org: string, team: string): Promise<void> {
    await this.#page.goto(`/org/${org}/teams/${team}`);
  }

  member(username: string): Locator {
    return this.main.getByRole('link', { name: username });
  }

  async addMember(username: string): Promise<void> {
    await this.main.getByRole('textbox', { name: 'Search users…' }).fill(username);
    await this.main.getByRole('button', { name: 'Add team member' }).click();
  }

  async leave(): Promise<void> {
    await this.main.getByRole('button', { name: 'Leave' }).click();
    const dialog = this.#page.getByRole('dialog', { name: 'Leave' });
    await dialog.getByRole('button', { name: 'Yes' }).click();
  }
}
