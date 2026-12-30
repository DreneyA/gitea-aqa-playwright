import { expect, test } from '../../../src/fixtures/index.ts';

test.use({ role: 'owner' });

const repo = '/repos/{owner}/{repo}';

test(
  'an owner creates a private repository',
  { tag: '@smoke' },
  async ({ api, app, page, repositories }) => {
    const ref = repositories.reserve();

    await app.newRepository.goto();
    await app.newRepository.createPrivate(ref.repo);

    await expect(page).toHaveURL(`/${ref.owner}/${ref.repo}`);
    await expect(app.repository.readmeTitle).toHaveText(ref.repo);

    const created = await api.owner.call('get', repo, { path: ref });
    const forOutsider = await api.outsider.send('get', repo, { path: ref });
    expect(created).toMatchObject({ private: true, default_branch: 'main' });
    expect(forOutsider.status).toBe(404);
  },
);

test('a repository name can be used only once', async ({ app, page, repositories }) => {
  const existing = await repositories.create();

  await app.newRepository.goto();
  await app.newRepository.createPrivate(existing.repo);

  await expect(app.document).toContainText('The repository name is already used.');
  await expect(page).toHaveURL('/repo/create');
});

test('deleting a repository requires its exact name', async ({ api, app, repositories }) => {
  const path = await repositories.create();
  const status = async () => (await api.owner.send('get', repo, { path })).status;

  await app.repositorySettings.goto(path);
  await app.repositorySettings.deleteRepository('wrong/name');
  await expect(app.document).toContainText('The repository name you entered is incorrect.');
  expect(await status()).toBe(200);

  await app.repositorySettings.goto(path);
  await app.repositorySettings.deleteRepository(`${path.owner}/${path.repo}`);
  await expect.poll(status).toBe(404);
});

test('a private repository becomes public after a confirmation', async ({
  api,
  app,
  repositories,
}) => {
  const path = await repositories.create({ private: true });
  const forAnonymous = async () => (await api.anonymous.send('get', repo, { path })).status;
  expect(await forAnonymous()).toBe(404);

  await app.repositorySettings.goto(path);
  await app.repositorySettings.makePublic();

  await expect.poll(forAnonymous).toBe(200);
});

test('a writer has no way to the settings', async ({ openAs, repositories }) => {
  const ref = await repositories.create({ collaborators: { writer: 'write' } });
  const owner = await openAs('owner');
  const writer = await openAs('writer');

  await owner.repository.goto(ref);
  await writer.repository.goto(ref);
  await expect(owner.repository.settingsLink).toBeVisible();
  await expect(writer.repository.readmeTitle).toBeVisible();
  await expect(writer.repository.settingsLink).toBeHidden();

  const response = await writer.page.goto(`/${ref.owner}/${ref.repo}/settings`);
  expect(response?.status()).toBe(404);
});

test('a menu item keeps its name when the page arrives in two parts', async ({
  openAs,
  repositories,
}) => {
  const ref = await repositories.create();
  const { page, repository } = await openAs('owner');
  const response = await page.goto(`/${ref.owner}/${ref.repo}`);
  const html = (await response?.text()) ?? '';
  const middleOfName =
    html.indexOf('Settings', html.indexOf(`/${ref.repo}/settings"`)) + 'Set'.length;

  // The browser parses the same page again, now with a pause where a slow network could make one.
  const write = (part: string): void => {
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- nothing else feeds the parser in parts
    document.write(part);
  };
  await page.evaluate(write, html.slice(0, middleOfName));
  await expect(page.getByRole('main').getByRole('link', { name: 'Activity' })).toBeVisible();
  await page.evaluate(write, html.slice(middleOfName));

  await expect(repository.settingsLink).toBeVisible();
  test.fail(true, 'docs/findings.md F-14: the menu wraps the first part of the name only');
  await expect(repository.settingsLink).toHaveAccessibleName('Settings');
});

test('search in Explore shows a private repository only to its members', async ({
  openAs,
  repositories,
}) => {
  const ref = await repositories.create({ collaborators: { reader: 'read' } });
  const reader = await openAs('reader');
  const outsider = await openAs('outsider');

  for (const app of [reader, outsider]) {
    await app.explore.goto();
    await app.explore.search(ref.repo);
  }

  await expect(reader.explore.repository(ref)).toBeVisible();
  await expect(outsider.explore.main).toContainText('No matching results found.');
});
