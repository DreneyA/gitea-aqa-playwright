import { expect, test } from '../../../src/fixtures/index.ts';
import { openPullRequest } from '../../../src/fixtures/pull-requests.ts';

test.use({ role: 'owner' });

const issues = '/repos/{owner}/{repo}/issues';

test('a double click creates one repository', async ({ app, page, repositories }) => {
  const ref = repositories.reserve();

  await app.newRepository.goto();
  await app.newRepository.fillPrivate(ref.repo);
  await app.newRepository.submitButton.dblclick();

  // A second request would end on the form with "The repository name is already used."
  await expect(page).toHaveURL(`/${ref.owner}/${ref.repo}`);
  await expect(app.repository.readmeTitle).toHaveText(ref.repo);
});

test('a double click creates one issue', async ({ api, app, page, repositories }) => {
  const path = await repositories.create();

  await app.newIssue.goto(path);
  await app.newIssue.fill({ title: 'Only once', body: 'Sent by a double click.' });
  await app.newIssue.submitButton.dblclick();

  await expect(page).toHaveURL(/\/issues\/\d+$/);
  const created = await api.owner.call('get', issues, { path });
  expect(created.map(({ title }) => title)).toEqual(['Only once']);
});

test('a double click adds one comment', async ({ api, app, repositories }) => {
  const ref = await repositories.create();
  await api.owner.call('post', issues, { path: ref, body: { title: 'Discussion' } });

  await app.issue.goto(ref, 1);
  await app.issue.fillComment('Only once');
  await app.issue.commentButton.dblclick();
  await expect(app.issue.paragraph('Only once')).toBeVisible();
  // One more comment, sent after the first, shows that nothing else was still on its way.
  await app.issue.fillComment('Afterwards');
  await app.issue.commentButton.click();
  await expect(app.issue.paragraph('Afterwards')).toBeVisible();

  const comments = await api.owner.call('get', `${issues}/{index}/comments`, {
    path: { ...ref, index: 1 },
  });
  expect(comments.map(({ body }) => body)).toEqual(['Only once', 'Afterwards']);
});

test('a merge from an outdated window is refused with a reason', async ({
  api,
  openAs,
  repositories,
}) => {
  const ref = await repositories.create({ collaborators: { writer: 'write' } });
  const index = await openPullRequest(api.owner, ref);
  const first = await openAs('owner');
  const second = await openAs('writer');
  for (const { pullRequest } of [first, second]) {
    await pullRequest.goto(ref, index);
    await pullRequest.mergeButton.click();
  }

  await first.pullRequest.confirmMergeButton.click();
  await expect(
    first.pullRequest.status('Pull request successfully merged and closed'),
  ).toBeVisible();
  await second.pullRequest.confirmMergeButton.click();

  await expect(second.document).toContainText('The pull request has been merged.');
  const commits = await api.owner.call('get', '/repos/{owner}/{repo}/commits', { path: ref });
  // The first commit, the commit of the pull request and one merge.
  expect(commits).toHaveLength(3);
});
