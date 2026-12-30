import { accounts } from '../../../src/config/roles.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

const issues = '/repos/{owner}/{repo}/issues';

test.describe('As a reader', () => {
  test.use({ role: 'reader' });

  test(
    'a reader opens an issue in a private repository',
    { tag: '@smoke' },
    async ({ api, app, page, repositories }) => {
      const ref = await repositories.create({ collaborators: { reader: 'read' } });
      const issue = { title: 'Login page is slow', body: 'It takes ten seconds to load.' };

      await app.newIssue.goto(ref);
      await app.newIssue.create(issue);

      await expect(page).toHaveURL(`/${ref.owner}/${ref.repo}/issues/1`);
      await expect(app.issue.title).toContainText(issue.title);
      await expect(app.issue.paragraph(issue.body)).toBeVisible();

      const saved = await api.owner.call('get', `${issues}/{index}`, {
        path: { ...ref, index: 1 },
      });
      expect(saved).toMatchObject({
        ...issue,
        state: 'open',
        user: { login: accounts.reader.username },
      });
    },
  );
});

test.describe('As the owner', () => {
  test.use({ role: 'owner' });

  test('an issue is discussed, closed and reopened', async ({ api, app, repositories }) => {
    const ref = await repositories.create();
    await api.owner.call('post', issues, { path: ref, body: { title: 'Broken link' } });
    const state = async () => {
      const issue = await api.owner.call('get', `${issues}/{index}`, {
        path: { ...ref, index: 1 },
      });
      return [issue.state, issue.comments];
    };

    await app.issue.goto(ref, 1);
    await app.issue.fillComment('Fixed in the last release.');
    await app.issue.commentButton.click();
    await expect(app.issue.paragraph('Fixed in the last release.')).toBeVisible();

    await app.issue.closeButton.click();
    await expect(app.issue.reopenButton).toBeVisible();
    expect(await state()).toEqual(['closed', 1]);

    await app.issue.reopenButton.click();
    await expect(app.issue.closeButton).toBeVisible();
    expect(await state()).toEqual(['open', 1]);
  });

  test('a label is added from the sidebar', async ({ api, app, repositories }) => {
    const ref = await repositories.create();
    const label = { name: 'needs-review', color: '#1d76db' };
    await api.owner.call('post', '/repos/{owner}/{repo}/labels', { path: ref, body: label });
    await api.owner.call('post', issues, { path: ref, body: { title: 'Unlabelled' } });

    await app.issue.goto(ref, 1);
    await app.issue.addLabel(label.name);

    // Once in the sidebar and once in the timeline.
    await expect(app.issue.label(label.name)).toHaveCount(2);
    const saved = await api.owner.call('get', `${issues}/{index}`, { path: { ...ref, index: 1 } });
    expect(saved.labels?.map(({ name }) => name)).toEqual([label.name]);
  });

  test('the list filters by state and by text', async ({ api, app, repositories }) => {
    const ref = await repositories.create();
    for (const [title, state] of [
      ['Open apple', 'open'],
      ['Open banana', 'open'],
      ['Closed cherry', 'closed'],
    ] as const) {
      const { number = 0 } = await api.owner.call('post', issues, { path: ref, body: { title } });
      const path = { ...ref, index: number };
      await api.owner.call('patch', `${issues}/{index}`, { path, body: { state } });
    }

    await app.issueList.goto(ref);
    await expect(app.issueList.issue('Open apple')).toBeVisible();
    await expect(app.issueList.issue('Closed cherry')).toBeHidden();

    await app.issueList.showClosed();
    await expect(app.issueList.issue('Closed cherry')).toBeVisible();
    await expect(app.issueList.issue('Open apple')).toBeHidden();

    // The search index is filled in the background.
    await expect(async () => {
      await app.issueList.goto(ref);
      await app.issueList.search('banana');
      await expect(app.issueList.issue('Open banana')).toBeVisible({ timeout: 1000 });
      await expect(app.issueList.issue('Open apple')).toBeHidden();
    }).toPass();
  });

  test('active content in Markdown is removed', async ({ api, app, page, repositories }) => {
    const ref = await repositories.create();
    const body = [
      'Harmless text',
      '<img src="x" onerror="document.title = \'owned\'">',
      '<script>document.title = "owned"</script>',
      '[link](javascript:document.title="owned")',
      '<iframe src="https://example.com"></iframe>',
    ].join('\n\n');
    await api.owner.call('post', issues, { path: ref, body: { title: 'Markdown', body } });

    await app.issue.goto(ref, 1);

    const rendered = app.issue.texts.first();
    await expect(rendered).toContainText('Harmless text');
    // The page also holds the escaped source, so a text search in the HTML would not do.
    const active = await rendered.evaluate((element) =>
      Array.from(
        // eslint-disable-next-line local/no-hidden-bans -- no locator finds an element by an attribute
        element.querySelectorAll('script, iframe, [onerror], a[href^="javascript:"]'),
        (found) => found.outerHTML,
      ),
    );
    expect(active).toEqual([]);
    await expect(page).not.toHaveTitle('owned');
  });

  test('a second editor is warned instead of overwriting the first', async ({
    api,
    openAs,
    repositories,
  }) => {
    const ref = await repositories.create({ collaborators: { writer: 'write' } });
    const body = 'Original';
    await api.owner.call('post', issues, { path: ref, body: { title: 'Shared text', body } });
    const first = await openAs('owner');
    const second = await openAs('writer');
    for (const { issue } of [first, second]) {
      await issue.goto(ref, 1);
      await issue.startEditingDescription();
    }

    await first.issue.saveDescription('First edit');
    await expect(first.issue.paragraph('First edit')).toBeVisible();
    await second.issue.saveDescription('Second edit');

    await expect(second.document).toContainText('already been changed by another user');
    const saved = await api.owner.call('get', `${issues}/{index}`, { path: { ...ref, index: 1 } });
    expect(saved.body).toBe('First edit');
  });
});
