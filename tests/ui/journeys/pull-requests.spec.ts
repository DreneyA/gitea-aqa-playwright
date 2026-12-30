import { accounts } from '../../../src/config/roles.ts';
import { mergedPullRequest } from '../../../src/db/queries.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { addFile, openPullRequest } from '../../../src/fixtures/pull-requests.ts';

const repo = '/repos/{owner}/{repo}';

test(
  'a change goes from a branch through review into main',
  { tag: '@smoke' },
  async ({ api, db, openAs, repositories }) => {
    const ref = await repositories.create({ collaborators: { writer: 'write' } });
    await addFile(api.writer, ref, { filepath: 'feature.txt', branch: 'feature' });
    const writer = await openAs('writer');
    const owner = await openAs('owner');

    await writer.newPullRequest.goto(ref, 'feature');
    await writer.newPullRequest.create('Add a feature');
    await expect(writer.pullRequest.title).toContainText('Add a feature');

    await owner.pullRequestFiles.goto(ref, 1);
    await owner.pullRequestFiles.approve();
    await expect(owner.pullRequest.main).toContainText('approved these changes');

    await writer.pullRequest.goto(ref, 1);
    await writer.pullRequest.merge();
    await expect(
      writer.pullRequest.status('Pull request successfully merged and closed'),
    ).toBeVisible();

    await writer.repository.goto(ref);
    await expect(writer.repository.file('feature.txt')).toBeVisible();

    const { id = 0 } = await api.owner.call('get', repo, { path: ref });
    const main = await api.owner.call('get', `${repo}/branches/{branch}`, {
      path: { ...ref, branch: 'main' },
    });
    expect(await mergedPullRequest(db, id)).toEqual({
      has_merged: true,
      is_closed: true,
      merged_commit_id: main.commit?.id,
      merger: accounts.writer.username,
    });
  },
);

test('a protected branch needs an approval before the merge', async ({
  api,
  openAs,
  repositories,
}) => {
  const ref = await repositories.create({ collaborators: { writer: 'write' } });
  const owner = await openAs('owner');
  const writer = await openAs('writer');

  await owner.branchProtection.goto(ref);
  await owner.branchProtection.protect('main', { requiredApprovals: 1 });
  await expect(owner.page).toHaveURL(/\/settings\/branches$/);
  const index = await openPullRequest(api.writer, ref);

  await writer.pullRequest.goto(ref, index);
  await expect(writer.pullRequest.status('No conflicts with base branch')).toBeVisible();
  await expect(writer.pullRequest.main).toContainText('At least 1 approving review is required');
  await expect(writer.pullRequest.mergeButton).toBeHidden();

  await owner.pullRequestFiles.goto(ref, index);
  await owner.pullRequestFiles.requestChanges('Please rename the file.');
  await expect(owner.pullRequest.status('Changes requested')).toBeVisible();
  await writer.pullRequest.goto(ref, index);
  await expect(writer.pullRequest.status('Changes requested')).toBeVisible();
  await expect(writer.pullRequest.mergeButton).toBeHidden();

  await owner.pullRequestFiles.goto(ref, index);
  await owner.pullRequestFiles.approve();
  await expect(owner.pullRequest.status('Changes approved')).toBeVisible();
  await writer.pullRequest.goto(ref, index);
  await expect(writer.pullRequest.mergeButton).toBeEnabled();
});

test('a protected branch refuses a direct push', async ({ api, openAs, repositories }) => {
  const ref = await repositories.create({ collaborators: { writer: 'write' } });
  await addFile(api.writer, ref, { filepath: 'before.txt', branch: 'main' });
  const owner = await openAs('owner');

  await owner.branchProtection.goto(ref);
  await owner.branchProtection.protect('main', { requiredApprovals: 0 });
  await expect(owner.page).toHaveURL(/\/settings\/branches$/);

  await expect(addFile(api.writer, ref, { filepath: 'after.txt', branch: 'main' })).rejects.toThrow(
    /returned 403/,
  );
});

test('an author cannot review their own pull request', async ({ api, openAs, repositories }) => {
  const ref = await repositories.create({ collaborators: { writer: 'write' } });
  const index = await openPullRequest(api.writer, ref);
  const author = await openAs('writer');
  const reviewer = await openAs('owner');

  for (const { pullRequestFiles } of [author, reviewer]) {
    await pullRequestFiles.goto(ref, index);
    await pullRequestFiles.openReview();
  }

  await expect(reviewer.pullRequestFiles.approveButton).toBeEnabled();
  await expect(author.pullRequestFiles.approveButton).toBeDisabled();
  await expect(author.pullRequestFiles.requestChangesButton).toBeDisabled();
});

test('a reader sees the pull request but cannot merge it', async ({
  api,
  openAs,
  repositories,
}) => {
  const ref = await repositories.create({ collaborators: { reader: 'read', writer: 'write' } });
  const index = await openPullRequest(api.writer, ref);
  const reader = await openAs('reader');
  const writer = await openAs('writer');

  for (const { pullRequest } of [reader, writer]) {
    await pullRequest.goto(ref, index);
    await expect(pullRequest.status('No conflicts with base branch')).toBeVisible();
  }

  await expect(writer.pullRequest.mergeButton).toBeVisible();
  await expect(reader.pullRequest.mergeButton).toBeHidden();
});

test.describe('As the owner', () => {
  test.use({ role: 'owner' });

  test('a draft cannot be merged', async ({ api, app, repositories }) => {
    const ref = await repositories.create();
    const index = await openPullRequest(api.owner, ref);

    await app.pullRequest.goto(ref, index);
    await expect(app.pullRequest.mergeButton).toBeEnabled();
    await app.pullRequest.convertToDraft();

    await expect(
      app.pullRequest.status('This pull request is still a work in progress'),
    ).toBeVisible();
    await expect(app.pullRequest.mergeButton).toBeDisabled();
  });

  test('a conflict is reported and blocks the merge', async ({ api, app, repositories }) => {
    const ref = await repositories.create();
    const index = await openPullRequest(api.owner, ref, { filepath: 'a.txt', content: 'one' });
    await addFile(api.owner, ref, { filepath: 'a.txt', content: 'two', branch: 'main' });

    await expect(async () => {
      await app.pullRequest.goto(ref, index);
      await expect(
        app.pullRequest.status('This branch has conflicts that must be resolved'),
      ).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(app.pullRequest.main).toContainText('a.txt');
    await expect(app.pullRequest.mergeButton).toBeHidden();
  });

  test('a comment on a line reaches the conversation', async ({ api, app, repositories }) => {
    const ref = await repositories.create();
    const content = 'first line\nsecond line\n';
    const index = await openPullRequest(api.owner, ref, { filepath: 'a.txt', content });

    await app.pullRequestFiles.goto(ref, index);
    await app.pullRequestFiles.commentOnLine('second line', 'Is this needed?');
    await expect(app.pullRequest.main).toContainText('Is this needed?');

    await app.pullRequest.goto(ref, index);
    await expect(app.issue.paragraph('Is this needed?')).toBeVisible();
    const reviews = await api.owner.call('get', `${repo}/pulls/{index}/reviews`, {
      path: { ...ref, index },
    });
    const comments = await api.owner.call('get', `${repo}/pulls/{index}/reviews/{id}/comments`, {
      path: { ...ref, index, id: reviews[0]?.id ?? 0 },
    });
    expect(comments).toMatchObject([{ path: 'a.txt', position: 2, body: 'Is this needed?' }]);
  });
});
