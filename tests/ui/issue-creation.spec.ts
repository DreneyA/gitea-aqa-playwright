import { accounts } from '../../src/config/roles.ts';
import { expect, test } from '../../src/fixtures/index.ts';

test.use({ role: 'reader' });

test(
  'a reader opens an issue in a private repository',
  { tag: '@smoke' },
  async ({ api, issuePage, newIssuePage, page, repositories }) => {
    const ref = await repositories.create({ collaborators: { reader: 'read' } });
    const issue = { title: 'Login page is slow', body: 'It takes ten seconds to load.' };

    await newIssuePage.goto(ref);
    await newIssuePage.create(issue);

    await expect(page).toHaveURL(`/${ref.owner}/${ref.repo}/issues/1`);
    await expect(issuePage.title).toContainText(issue.title);
    await expect(issuePage.paragraph(issue.body)).toBeVisible();

    const saved = await api.owner.send('get', '/repos/{owner}/{repo}/issues/{index}', {
      path: { ...ref, index: 1 },
    });
    expect(saved.body).toMatchObject({
      ...issue,
      state: 'open',
      user: { login: accounts.reader.username },
    });
  },
);
