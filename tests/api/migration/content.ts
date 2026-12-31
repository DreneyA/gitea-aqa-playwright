import type { GiteaClient } from '../../../src/api/client.ts';
import type { RepositoryRef } from '../../../src/api/types.ts';
import { addFile, openPullRequest } from '../../../src/fixtures/pull-requests.ts';

const repo = '/repos/{owner}/{repo}';

/** Fills a repository with one of everything that a migration carries over. */
export async function fillRepository(client: GiteaClient, path: RepositoryRef): Promise<void> {
  const label = await client.call('post', `${repo}/labels`, {
    path,
    body: { name: 'bug', color: '#ee0701', description: 'Something is broken' },
  });
  const milestone = await client.call('post', `${repo}/milestones`, {
    path,
    body: { title: 'v1', description: 'First version', due_on: '2030-01-31T23:59:59Z' },
  });
  await client.call('post', `${repo}/milestones`, {
    path,
    // Has a date, because a migration invents one for a milestone without it: see F-15 and its own test.
    body: { title: 'v0', due_on: '2029-01-31T23:59:59Z', state: 'closed' },
  });
  await client.call('post', `${repo}/issues`, {
    path,
    body: {
      title: 'Open issue',
      body: 'Text with **Markdown**, ünïcode and a reference to #2',
      labels: [label.id ?? 0],
      milestone: milestone.id ?? 0,
    },
  });
  await client.call('post', `${repo}/issues`, { path, body: { title: 'Closed issue' } });
  await client.call('patch', `${repo}/issues/{index}`, {
    path: { ...path, index: 2 },
    body: { state: 'closed' },
  });
  for (const body of ['First comment', 'Second comment']) {
    await client.call('post', `${repo}/issues/{index}/comments`, {
      path: { ...path, index: 1 },
      body: { body },
    });
  }
  const merged = await openPullRequest(client, path, {
    title: 'Merged pull request',
    branch: 'merged',
    filepath: 'merged.txt',
  });
  await client.call('post', `${repo}/pulls/{index}/merge`, {
    path: { ...path, index: merged },
    body: { do: 'merge' },
  });
  const open = await openPullRequest(client, path, {
    title: 'Open pull request',
    branch: 'open',
    filepath: 'open.txt',
  });
  await client.call('post', `${repo}/pulls/{index}/reviews`, {
    path: { ...path, index: open },
    body: { event: 'COMMENT', body: 'Review text' },
  });
  await addFile(client, path, { filepath: 'docs/guide.md', content: '# Guide', branch: 'main' });
  await client.call('post', `${repo}/releases`, {
    path,
    body: {
      tag_name: 'v1.0',
      name: 'Version 1',
      body: 'Notes',
      target_commitish: 'main',
      prerelease: true,
    },
  });
}

/** Everything a user would miss after a migration, without ids and addresses of the instance. */
export async function readContent(client: GiteaClient, path: RepositoryRef) {
  const all = { path, query: { state: 'all', limit: 50 } } as const;
  const branches = await client.call('get', `${repo}/branches`, { path });
  const tags = await client.call('get', `${repo}/tags`, { path });
  const labels = await client.call('get', `${repo}/labels`, { path });
  const milestones = await client.call('get', `${repo}/milestones`, all);
  const issues = await client.call('get', `${repo}/issues`, all);
  const comments = await client.call('get', `${repo}/issues/comments`, { path });
  const pulls = await client.call('get', `${repo}/pulls`, all);
  const releases = await client.call('get', `${repo}/releases`, { path });
  const reviews = await Promise.all(
    pulls.map(async ({ number = 0 }) => {
      const target = { path: { ...path, index: number } };
      return { number, items: await client.call('get', `${repo}/pulls/{index}/reviews`, target) };
    }),
  );

  const byNumber = (a: { number?: number }, b: { number?: number }) =>
    (a.number ?? 0) - (b.number ?? 0);
  return {
    branches: branches
      .map(({ name = '', commit }) => ({ name, sha: commit?.id }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    tags: tags.map(({ name, commit }) => ({ name, sha: commit?.sha })),
    labels: labels.map(({ name, color, description }) => ({ name, color, description })),
    milestones: milestones.map((item) => ({
      title: item.title,
      description: item.description,
      due: item.due_on,
      state: item.state,
      openIssues: item.open_issues,
      closedIssues: item.closed_issues,
    })),
    issues: issues.toSorted(byNumber).map((item) => ({
      number: item.number,
      title: item.title,
      body: item.body,
      state: item.state,
      author: item.user?.login,
      created: item.created_at,
      closed: item.closed_at,
      labels: item.labels?.map(({ name }) => name),
      milestone: item.milestone?.title,
    })),
    // Not sorted: the order of a conversation is a part of it.
    comments: comments.map(({ body, user }) => ({ body, author: user?.login })),
    pulls: pulls.toSorted(byNumber).map((item) => ({
      number: item.number,
      merged: item.merged,
      mergeCommit: item.merge_commit_sha,
      head: item.head?.sha,
      base: item.base?.ref,
    })),
    // Without the commit, which is lost: see F-13 and its own test.
    reviews: reviews.toSorted(byNumber).flatMap(({ number, items }) =>
      items.map((item) => ({
        number,
        state: item.state,
        body: item.body,
        author: item.user?.login,
      })),
    ),
    releases: releases.map(({ tag_name, name, body, prerelease }) => ({
      tag: tag_name,
      name,
      body,
      prerelease,
    })),
  };
}
