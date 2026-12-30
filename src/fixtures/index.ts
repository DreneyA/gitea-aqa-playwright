import { test as base } from '@playwright/test';
import type { ClientOptions, GiteaClient } from '../api/client.ts';
import { Contract } from '../api/contract.ts';
import { openClient, type Credentials } from '../api/session.ts';
import { issueToken, revokeToken, type TokenScope } from '../api/tokens.ts';
import { uniqueName } from '../builders/names.ts';
import { accounts, storageStatePath, type AccountRole, type Role } from '../config/roles.ts';
import { Database } from '../db/database.ts';
import { IssuePage } from '../pages/issue-page.ts';
import { NewIssuePage } from '../pages/new-issue-page.ts';
import { NewRepositoryPage } from '../pages/new-repository-page.ts';
import { RepositoryPage } from '../pages/repository-page.ts';
import { SignInPage } from '../pages/sign-in-page.ts';
import { runCleanup, type CleanupStep } from './cleanup.ts';
import { OrganizationFactory } from './organizations.ts';
import { RepositoryFactory } from './repositories.ts';
import { UserFactory } from './users.ts';

/**
 * Opens a client with a token that has exactly the given scopes, or with the password for the few
 * endpoints that refuse tokens. The client is closed when the test ends.
 */
type Connect = (
  account: { username: string; password: string },
  access: readonly TokenScope[] | 'password',
  options?: ClientOptions,
) => Promise<GiteaClient>;

const isStandingAccount = ({ username }: { username: string }): boolean =>
  Object.values(accounts).some((account) => account.username === username);

interface WorkerFixtures {
  /** One API client per role. Tokens live as long as the worker. */
  api: Readonly<Record<Role, GiteaClient>>;
  db: Database;
  contract: Contract;
}

interface TestFixtures {
  /** Who the browser is signed in as. Set it with `test.use({ role: 'reader' })`. */
  role: Role;
  organizations: OrganizationFactory;
  repositories: RepositoryFactory;
  users: UserFactory;
  connect: Connect;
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
        const token = await issueToken(accounts[role], tokenName, accounts[role].scopes);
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

  db: [
    async ({}, use) => {
      const db = new Database();
      await use(db);
      await db.close();
    },
    { scope: 'worker' },
  ],

  contract: [async ({}, use) => use(await Contract.load()), { scope: 'worker' }],

  role: ['anonymous', { option: true }],

  storageState: async ({ role }, use) => {
    await use(role === 'anonymous' ? { cookies: [], origins: [] } : storageStatePath(role));
  },

  organizations: async ({ api }, use) => {
    const factory = new OrganizationFactory(api.owner);
    await use(factory);
    await factory.cleanup();
  },

  users: async ({ api }, use) => {
    const factory = new UserFactory(api.admin);
    await use(factory);
    await factory.cleanup();
  },

  // Depends on users, so clients are closed before their account is deleted.
  connect: async ({ users: _ }, use) => {
    const cleanup: CleanupStep[] = [];
    await use(async (account, access, options) => {
      if (access === 'password') {
        const client = await openClient({ kind: 'basic', ...account }, options);
        cleanup.push(() => client.dispose());
        return client;
      }
      const name = uniqueName('token');
      const token = await issueToken(account, name, access);
      // The token of a throwaway user goes away with the user, whom the test may have deleted.
      if (isStandingAccount(account)) cleanup.push(() => revokeToken(account, name));
      const client = await openClient({ kind: 'token', token }, options);
      cleanup.push(() => client.dispose());
      return client;
    });
    await runCleanup(cleanup);
  },

  // Depends on organizations: an organization that still has repositories cannot be deleted.
  repositories: async ({ api, organizations: _ }, use) => {
    const factory = new RepositoryFactory(api);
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
