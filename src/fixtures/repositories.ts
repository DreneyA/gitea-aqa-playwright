import type { GiteaClient } from '../api/client.ts';
import type { RepositoryRef } from '../api/types.ts';
import { uniqueName } from '../builders/names.ts';
import { accounts, type AccountRole } from '../config/roles.ts';
import { runCleanup } from './cleanup.ts';

type Permission = 'read' | 'write' | 'admin';

interface CreateOptions {
  readonly private?: boolean;
  readonly collaborators?: Partial<Record<AccountRole, Permission>>;
}

/** Creates repositories for one test and deletes them when the test ends, passed or failed. */
export class RepositoryFactory {
  readonly #owner: GiteaClient;
  readonly #created: RepositoryRef[] = [];

  constructor(owner: GiteaClient) {
    this.#owner = owner;
  }

  /** Reserves a unique name for a repository that the test creates itself, for example in the UI. */
  reserve(): RepositoryRef {
    const ref = { owner: accounts.owner.username, repo: uniqueName('repo') };
    this.#created.push(ref);
    return ref;
  }

  async create({
    private: isPrivate = true,
    collaborators = {},
  }: CreateOptions = {}): Promise<RepositoryRef> {
    const ref = this.reserve();
    await this.#owner.call('post', '/user/repos', {
      body: { name: ref.repo, private: isPrivate, auto_init: true, default_branch: 'main' },
    });
    for (const [role, permission] of Object.entries(collaborators)) {
      await this.#owner.call('put', '/repos/{owner}/{repo}/collaborators/{collaborator}', {
        path: { ...ref, collaborator: accounts[role as AccountRole].username },
        body: { permission },
      });
    }
    return ref;
  }

  async cleanup(): Promise<void> {
    await runCleanup(this.#created.map((ref) => () => this.#delete(ref)));
  }

  async #delete(ref: RepositoryRef): Promise<void> {
    const { status } = await this.#owner.send('delete', '/repos/{owner}/{repo}', { path: ref });
    // 404: the test deleted the repository itself or failed before creating it.
    if (status !== 204 && status !== 404) throw new Error(`${ref.owner}/${ref.repo}: ${status}`);
  }
}
