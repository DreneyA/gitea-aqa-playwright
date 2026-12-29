import type { Locator, Page } from '@playwright/test';

/** Top bar, present on every page. */
export class NavigationBar {
  readonly signInLink: Locator;
  readonly profileMenu: Locator;

  constructor(page: Page) {
    const root = page.getByRole('navigation', { name: 'Navigation Bar' });
    this.signInLink = root.getByRole('link', { name: 'Sign In' });
    this.profileMenu = root.getByRole('menu', { name: 'Profile and Settings…' });
  }
}
