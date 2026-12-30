import { expect, test } from '../../src/fixtures/index.ts';
import { openPullRequest } from '../../src/fixtures/pull-requests.ts';

// Only what a functional test cannot see: layout, colours and rendering. Names of repositories are
// unique in every run, so each snapshot is taken of a part of the page without them.

test('sign-in form', async ({ app }) => {
  await app.signIn.goto();

  await expect(app.signIn.main).toHaveScreenshot('sign-in.png');
});

test.describe('As the owner', () => {
  test.use({ role: 'owner' });

  test('rendered Markdown', async ({ api, app, repositories }) => {
    const ref = await repositories.create();
    const body = [
      '## Steps',
      '1. Open the **settings**\n2. Press `Save`',
      '- [x] reproduced\n- [ ] fixed',
      '| Role | Status |\n| --- | ---: |\n| reader | 403 |',
      '```ts\nconst answer: number = 42; // a comment\n```',
      '> [!WARNING]\n> This cannot be undone.',
    ].join('\n\n');
    await api.owner.call('post', '/repos/{owner}/{repo}/issues', {
      path: ref,
      body: { title: 'Markdown', body },
    });

    await app.issue.goto(ref, 1);

    await expect(app.issue.texts.first()).toHaveScreenshot('markdown.png');
  });

  test('code of a new file', async ({ api, app, repositories }) => {
    const ref = await repositories.create();
    const content = 'const port = 3000;\nexport default port;\n';
    const index = await openPullRequest(api.owner, ref, { filepath: 'port.ts', content });

    await app.pullRequestFiles.goto(ref, index);

    await expect(app.pullRequestFiles.diff).toHaveScreenshot('diff.png');
  });
});
