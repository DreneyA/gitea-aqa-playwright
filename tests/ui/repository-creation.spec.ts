import { expect, test } from '../../src/fixtures/index.ts';

test.use({ role: 'owner' });

test(
  'an owner creates a private repository',
  { tag: '@smoke' },
  async ({ api, newRepositoryPage, page, repositories, repositoryPage }) => {
    const ref = repositories.reserve();

    await newRepositoryPage.goto();
    await newRepositoryPage.createPrivate(ref.repo);

    await expect(page).toHaveURL(`/${ref.owner}/${ref.repo}`);
    await expect(repositoryPage.readmeTitle).toHaveText(ref.repo);

    const forOwner = await api.owner.send('get', '/repos/{owner}/{repo}', { path: ref });
    const forOutsider = await api.outsider.send('get', '/repos/{owner}/{repo}', { path: ref });
    expect(forOwner.body).toMatchObject({ private: true, default_branch: 'main' });
    expect(forOutsider.status).toBe(404);
  },
);
