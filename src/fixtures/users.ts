import { randomBytes } from 'node:crypto';
import type { GiteaClient } from '../api/client.ts';
import { uniqueName } from '../builders/names.ts';
import { runCleanup } from './cleanup.ts';

export interface TestUser {
  readonly id: number;
  readonly username: string;
  readonly email: string;
  readonly password: string;
}

/** Creates throwaway accounts for tests that change or delete a user. */
export class UserFactory {
  readonly #admin: GiteaClient;
  readonly #created: string[] = [];

  constructor(admin: GiteaClient) {
    this.#admin = admin;
  }

  /** Reserves a username that the test creates itself. */
  reserve(): Omit<TestUser, 'id'> {
    const username = uniqueName('user');
    this.#created.push(username);
    return {
      username,
      email: `${username}@example.test`,
      password: randomBytes(16).toString('hex'),
    };
  }

  async create(): Promise<TestUser> {
    const user = this.reserve();
    const { id } = await this.#admin.call('post', '/admin/users', {
      body: { ...user, must_change_password: false },
    });
    if (!id) throw new Error(`Gitea returned no id for ${user.username}`);
    return { id, ...user };
  }

  async cleanup(): Promise<void> {
    await runCleanup(
      this.#created.map((username) => async () => {
        const { status } = await this.#admin.send('delete', '/admin/users/{username}', {
          path: { username },
          query: { purge: true },
        });
        if (status !== 204 && status !== 404) throw new Error(`User ${username}: ${status}`);
      }),
    );
  }
}
