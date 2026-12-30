import type { GiteaClient } from '../api/client.ts';
import { uniqueName } from '../builders/names.ts';
import { accounts, type AccountRole } from '../config/roles.ts';
import { runCleanup } from './cleanup.ts';

const TEAM_UNITS = ['repo.code', 'repo.issues', 'repo.pulls', 'repo.releases'] as const;

interface TeamOptions {
  readonly permission: 'read' | 'write' | 'admin';
  readonly members?: readonly AccountRole[];
  readonly visibility?: 'private' | 'limited' | 'public';
  readonly allRepositories?: boolean;
}

/** Creates organizations owned by the owner role and deletes them when the test ends. */
export class OrganizationFactory {
  readonly #owner: GiteaClient;
  readonly #created: string[] = [];

  constructor(owner: GiteaClient) {
    this.#owner = owner;
  }

  /** Reserves a name that the test creates itself, for example in the UI. */
  reserve(): string {
    const name = uniqueName('org');
    this.#created.push(name);
    return name;
  }

  async create(visibility: 'public' | 'limited' | 'private' = 'private'): Promise<string> {
    const username = this.reserve();
    await this.#owner.call('post', '/orgs', { body: { username, visibility } });
    return username;
  }

  async createTeam(org: string, options: TeamOptions): Promise<{ id: number; name: string }> {
    const { permission, members = [], visibility = 'private', allRepositories = true } = options;
    const name = uniqueName('team').slice(-30);
    const team = await this.#owner.call('post', '/orgs/{org}/teams', {
      path: { org },
      body: {
        name,
        permission,
        visibility,
        includes_all_repositories: allRepositories,
        units_map: Object.fromEntries(TEAM_UNITS.map((unit) => [unit, permission])),
      },
    });
    if (!team.id) throw new Error(`Gitea returned no id for team ${name}`);
    for (const role of members) {
      await this.#owner.call('put', '/teams/{id}/members/{username}', {
        path: { id: team.id, username: accounts[role].username },
      });
    }
    return { id: team.id, name };
  }

  async cleanup(): Promise<void> {
    await runCleanup(
      this.#created.map((org) => async () => {
        await this.#deleteRepositories(org);
        const { status } = await this.#owner.send('delete', '/orgs/{org}', { path: { org } });
        if (status !== 204 && status !== 404) throw new Error(`Organization ${org}: ${status}`);
      }),
    );
  }

  /** Gitea refuses to delete an organization that still owns repositories. */
  async #deleteRepositories(org: string): Promise<void> {
    const { status } = await this.#owner.send('get', '/orgs/{org}', { path: { org } });
    if (status === 404) return;
    const firstPage = () => this.#owner.call('get', '/orgs/{org}/repos', { path: { org } });
    // Deleting shifts the pages, so the first page is read again until it is empty.
    for (let repos = await firstPage(); repos.length > 0; repos = await firstPage()) {
      for (const { name = '' } of repos) {
        await this.#owner.call('delete', '/repos/{owner}/{repo}', {
          path: { owner: org, repo: name },
        });
      }
    }
  }
}
