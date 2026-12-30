import type { Page } from '@playwright/test';
import type { RepositoryRef } from '../api/types.ts';

export class BranchProtectionPage {
  readonly #page: Page;

  constructor(page: Page) {
    this.#page = page;
  }

  async goto({ owner, repo }: RepositoryRef): Promise<void> {
    await this.#page.goto(`/${owner}/${repo}/settings/branches/edit`);
  }

  /** The form disables direct pushes by default. */
  async protect(branch: string, rule: { requiredApprovals: number }): Promise<void> {
    await this.#page.getByRole('textbox', { name: 'Protected Branch Name Pattern' }).fill(branch);
    await this.#page
      .getByRole('spinbutton', { name: 'Required approvals:' })
      .fill(String(rule.requiredApprovals));
    await this.#page.getByRole('checkbox', { name: 'Block merge on rejected reviews' }).check();
    await this.#page.getByRole('button', { name: 'Save Rule' }).click();
  }
}
