import { accounts } from '../../../src/config/roles.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

test('a reader contributes to a private repository through a private fork', async ({
  api,
  repositories,
}) => {
  const source = await repositories.create({ collaborators: { reader: 'read' } });
  const fork = repositories.reserve(accounts.reader.username);

  await api.reader.call('post', '/repos/{owner}/{repo}/forks', {
    path: source,
    body: { name: fork.repo },
  });
  await api.reader.call('post', '/repos/{owner}/{repo}/contents/{filepath}', {
    path: { ...fork, filepath: 'fix.txt' },
    body: { content: '', message: 'Fix', branch: 'main', new_branch: 'fix' },
  });
  const pull = await api.reader.send('post', '/repos/{owner}/{repo}/pulls', {
    path: source,
    body: { title: 'Fix', head: `${fork.owner}:fix`, base: 'main' },
  });
  const forkForOutsider = await api.outsider.send('get', '/repos/{owner}/{repo}', { path: fork });

  expect(pull.status).toBe(201);
  expect(forkForOutsider.status, 'the fork must not publish the private code').toBe(404);
});
