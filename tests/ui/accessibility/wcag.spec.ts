import { uniqueName } from '../../../src/builders/names.ts';
import { expect, test } from '../../../src/fixtures/index.ts';
import { openPullRequest } from '../../../src/fixtures/pull-requests.ts';
import { ownerPages, publicPages } from './pages.ts';
import { knownViolations, violations } from './scan.ts';

for (const { name, path } of publicPages) {
  test(`WCAG 2.1 AA: ${name}`, async ({ page }) => {
    await page.goto(path);

    expect(await violations(page)).toEqual(knownViolations(name));
  });
}

for (const { name, path } of ownerPages) {
  test(`WCAG 2.1 AA: ${name}`, async ({ connect, openAs, users }) => {
    // A new user, because the notifications and the activity of a shared one change all the time.
    const user = await users.create();
    const client = await connect(user, ['write:repository', 'write:issue', 'write:user']);
    const ref = { owner: user.username, repo: uniqueName('repo') };
    await client.call('post', '/user/repos', {
      body: { name: ref.repo, auto_init: true, default_branch: 'main' },
    });
    await client.call('post', '/repos/{owner}/{repo}/issues', {
      path: ref,
      body: { title: 'An issue', body: 'Text' },
    });
    await openPullRequest(client, ref, { content: 'one line\n' });
    const { page } = await openAs(user);

    await page.goto(path(ref));

    expect(await violations(page)).toEqual(knownViolations(name));
  });
}
