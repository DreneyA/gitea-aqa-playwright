import { expect } from '@playwright/test';
import type { GiteaClient } from '../api/client.ts';
import type { RepositoryRef } from '../api/types.ts';

interface NewFile {
  readonly filepath: string;
  readonly content?: string;
  /** Created from main if it is not main itself. */
  readonly branch: string;
}

export async function addFile(
  client: GiteaClient,
  ref: RepositoryRef,
  { filepath, content = '', branch }: NewFile,
): Promise<void> {
  await client.call('post', '/repos/{owner}/{repo}/contents/{filepath}', {
    path: { ...ref, filepath },
    body: {
      content: Buffer.from(content).toString('base64'),
      message: `Add ${filepath}`,
      branch: 'main',
      ...(branch === 'main' ? {} : { new_branch: branch }),
    },
  });
}

/** Opens a pull request to main with one new file, and waits until Gitea has checked it. */
export async function openPullRequest(
  client: GiteaClient,
  ref: RepositoryRef,
  {
    title = 'Existing pull request',
    branch = 'proposal',
    filepath = 'proposal.txt',
    content = '',
  } = {},
): Promise<number> {
  await addFile(client, ref, { filepath, content, branch });
  const { number = 0 } = await client.call('post', '/repos/{owner}/{repo}/pulls', {
    path: ref,
    body: { title, head: branch, base: 'main' },
  });
  const isMergeable = async () => {
    const pull = await client.call('get', '/repos/{owner}/{repo}/pulls/{index}', {
      path: { ...ref, index: number },
    });
    return pull.mergeable;
  };
  // Gitea checks for conflicts in the background and refuses to merge until it is done.
  await expect.poll(isMergeable, { intervals: [50, 100, 200] }).toBe(true);
  return number;
}
