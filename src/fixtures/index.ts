import { test as base } from '@playwright/test';
import type { ClientOptions, GiteaClient } from '../api/client.ts';
import { Contract } from '../api/contract.ts';
import { openClient, type Credentials } from '../api/session.ts';
import { issueToken, revokeToken, type TokenScope } from '../api/tokens.ts';
import { uniqueName } from '../builders/names.ts';
import { accounts, storageStatePath, type AccountRole, type Role } from '../config/roles.ts';
import { Database } from '../db/database.ts';
import { App } from '../pages/app.ts';
import { runCleanup, type CleanupStep } from './cleanup.ts';
import { OrganizationFactory } from './organizations.ts';
import { RepositoryFactory } from './repositories.ts';
import { UserFactory, type TestUser } from './users.ts';

/**
 * Opens a client with a token that has exactly the given scopes, or with the password for the few
 * endpoints that refuse tokens. The client is closed when the test ends.
 */
type Connect = (
  account: { username: string; password: string },
  access: readonly TokenScope[] | 'password',
  options?: ClientOptions,
) => Promise<GiteaClient>;

type CreateToken = (
  account: { username: string; password: string },
  scopes: readonly TokenScope[],
) => Promise<string>;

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
  /** Creates a token for a call that needs the value itself. It is revoked when the test ends. */
  createToken: CreateToken;
  connect: Connect;
  /** All pages in the window of the test itself. */
  app: App;
  /** Opens one more window, signed in as a role or as a throwaway user. */
  openAs: (who: AccountRole | TestUser) => Promise<App>;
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

  createToken: async ({}, use) => {
    const cleanup: CleanupStep[] = [];
    await use(async (account, scopes) => {
      const name = uniqueName('token');
      const token = await issueToken(account, name, scopes);
      // The token of a throwaway user goes away with the user, whom the test may have deleted.
      if (isStandingAccount(account)) cleanup.push(() => revokeToken(account, name));
      return token;
    });
    await runCleanup(cleanup);
  },

  // Depends on users, so clients are closed before their account is deleted.
  connect: async ({ createToken, users: _ }, use) => {
    const cleanup: CleanupStep[] = [];
    await use(async (account, access, options) => {
      if (access === 'password') {
        const client = await openClient({ kind: 'basic', ...account }, options);
        cleanup.push(() => client.dispose());
        return client;
      }
      const token = await createToken(account, access);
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

  app: async ({ page }, use) => use(new App(page)),

  // Depends on users, so windows are closed before their account is deleted.
  openAs: async ({ browser, users: _ }, use) => {
    const cleanup: CleanupStep[] = [];
    await use(async (who) => {
      const isRole = typeof who === 'string';
      const context = await browser.newContext({
        storageState: isRole ? storageStatePath(who) : { cookies: [], origins: [] },
      });
      cleanup.push(() => context.close());
      const app = new App(await context.newPage());
      if (!isRole) {
        await app.signIn.goto();
        await app.signIn.signIn(who.username, who.password);
        await app.navigationBar.profileMenu.waitFor();
      }
      return app;
    });
    await runCleanup(cleanup);
  },
});

export { expect, type Page } from '@playwright/test';
