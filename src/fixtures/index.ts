import { test as base } from '@playwright/test';
import type { GiteaClient } from '../api/client.ts';
import { openClient, type Credentials } from '../api/session.ts';
import { issueToken, revokeToken } from '../api/tokens.ts';
import { uniqueName } from '../builders/names.ts';
import { accounts, storageStatePath, type AccountRole, type Role } from '../config/roles.ts';
import { IssuePage } from '../pages/issue-page.ts';
import { NewIssuePage } from '../pages/new-issue-page.ts';
import { NewRepositoryPage } from '../pages/new-repository-page.ts';
import { RepositoryPage } from '../pages/repository-page.ts';
import { SignInPage } from '../pages/sign-in-page.ts';
import { runCleanup, type CleanupStep } from './cleanup.ts';
import { RepositoryFactory } from './repositories.ts';

interface WorkerFixtures {
  /** One API client per role. Tokens live as long as the worker. */
  api: Readonly<Record<Role, GiteaClient>>;
}

interface TestFixtures {
  /** Who the browser is signed in as. Set it with `test.use({ role: 'reader' })`. */
  role: Role;
  repositories: RepositoryFactory;
  signInPage: SignInPage;
  newRepositoryPage: NewRepositoryPage;
  repositoryPage: RepositoryPage;
  newIssuePage: NewIssuePage;
  issuePage: IssuePage;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  api: [
    async ({}, use) => {
      const tokenName = uniqueName('token');
      const cleanup: CleanupStep[] = [];

      const open = async (credentials: Credentials): Promise<GiteaClient> => {
        const client = await openClient(credentials);
        cleanup.push(() => client.dispose());
        return client;
      };
      const openAs = async (role: AccountRole): Promise<GiteaClient> => {
        const token = await issueToken(accounts[role], tokenName);
        cleanup.push(() => revokeToken(accounts[role], tokenName));
        return open({ kind: 'token', token });
      };

      // The finally block also covers a setup that fails halfway.
      try {
        await use({
          admin: await openAs('admin'),
          owner: await openAs('owner'),
          writer: await openAs('writer'),
          reader: await openAs('reader'),
          outsider: await openAs('outsider'),
          anonymous: await open({ kind: 'anonymous' }),
        });
      } finally {
        await runCleanup(cleanup);
      }
    },
    { scope: 'worker' },
  ],

  role: ['anonymous', { option: true }],

  storageState: async ({ role }, use) => {
    await use(role === 'anonymous' ? { cookies: [], origins: [] } : storageStatePath(role));
  },

  repositories: async ({ api }, use) => {
    const factory = new RepositoryFactory(api.owner);
    await use(factory);
    await factory.cleanup();
  },

  signInPage: async ({ page }, use) => use(new SignInPage(page)),
  newRepositoryPage: async ({ page }, use) => use(new NewRepositoryPage(page)),
  repositoryPage: async ({ page }, use) => use(new RepositoryPage(page)),
  newIssuePage: async ({ page }, use) => use(new NewIssuePage(page)),
  issuePage: async ({ page }, use) => use(new IssuePage(page)),
});

export { expect } from '@playwright/test';
