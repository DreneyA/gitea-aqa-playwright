import type { GiteaClient } from '../api/client.ts';
import type { RepositoryRef } from '../api/types.ts';
import { uniqueName } from '../builders/names.ts';
import { accounts, type AccountRole, type Role } from '../config/roles.ts';
import { runCleanupInOrder } from './cleanup.ts';

type Permission = 'read' | 'write' | 'admin';

interface CreateOptions {
  readonly private?: boolean;
  /** Who creates and owns the repository. */
  readonly as?: AccountRole;
  /** Create the repository in this organization instead of the owner's account. */
  readonly org?: string;
  readonly collaborators?: Partial<Record<AccountRole, Permission>>;
}

/** Creates repositories for one test and deletes them when the test ends, passed or failed. */
export class RepositoryFactory {
  readonly #api: Readonly<Record<Role, GiteaClient>>;
  readonly #created: RepositoryRef[] = [];

  constructor(api: Readonly<Record<Role, GiteaClient>>) {
    this.#api = api;
  }

  /** Reserves a unique name for a repository that the test creates itself, for example in the UI. */
  reserve(owner: string = accounts.owner.username): RepositoryRef {
    const ref = { owner, repo: uniqueName('repo') };
    this.track(ref);
    return ref;
  }

  /** Also deletes a repository whose name the test does not choose, for example a fork. */
  track(ref: RepositoryRef): void {
    this.#created.push(ref);
  }

  async create(options: CreateOptions = {}): Promise<RepositoryRef> {
    const { private: isPrivate = true, as = 'owner', org, collaborators = {} } = options;
    const client = this.#api[as];
    const ref = this.reserve(org ?? accounts[as].username);
    const body = { name: ref.repo, private: isPrivate, auto_init: true, default_branch: 'main' };
    if (org) {
      await client.call('post', '/orgs/{org}/repos', { path: { org }, body });
    } else {
      await client.call('post', '/user/repos', { body });
    }
    for (const [role, permission] of Object.entries(collaborators)) {
      await client.call('put', '/repos/{owner}/{repo}/collaborators/{collaborator}', {
        path: { ...ref, collaborator: accounts[role as AccountRole].username },
        body: { permission },
      });
    }
    return ref;
  }

  async cleanup(): Promise<void> {
    // One at a time: deleting a fork together with its source ends in a database deadlock,
    // see docs/findings.md F-04.
    await runCleanupInOrder(this.#created.map((ref) => () => this.#delete(ref)));
  }

  async #delete({ owner, repo }: RepositoryRef): Promise<void> {
    const admin = this.#api.admin;
    const { status } = await admin.send('delete', '/repos/{owner}/{repo}', {
      path: { owner, repo },
    });
    // 404: the test deleted the repository itself or failed before creating it.
    if (status === 204 || status === 404) return;
    // 301: the test transferred it. The name is unique, so a search finds the new owner.
    if (status !== 301) throw new Error(`${owner}/${repo}: ${status}`);
    const moved = await admin.call('get', '/repos/search', { query: { q: repo } });
    const newOwner = moved.data?.find(({ name }) => name === repo)?.owner?.login;
    if (!newOwner) throw new Error(`${owner}/${repo} was transferred, its new owner is not found`);
    await admin.call('delete', '/repos/{owner}/{repo}', { path: { owner: newOwner, repo } });
  }
}
