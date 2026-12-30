import type { Locator, Page } from '@playwright/test';

/** Top bar, present on every page. */
export class NavigationBar {
  readonly signInLink: Locator;
  readonly profileMenu: Locator;
  readonly #root: Locator;

  constructor(page: Page) {
    this.#root = page.getByRole('navigation', { name: 'Navigation Bar' });
    this.signInLink = this.#root.getByRole('link', { name: 'Sign In' });
    this.profileMenu = this.#root.getByRole('menu', { name: 'Profile and Settings…' });
  }

  async signOut(): Promise<void> {
    await this.profileMenu.click();
    await this.#root.getByRole('menuitem', { name: 'Sign Out' }).click();
  }
}
