import { expect, test } from '../../../src/fixtures/index.ts';

const repo = '/repos/{owner}/{repo}';

// Each of these is a separate handler that has to repeat the access check.
const subresources = [
  `${repo}/issues`,
  `${repo}/issues/comments`,
  `${repo}/pulls`,
  `${repo}/commits`,
  `${repo}/branches`,
  `${repo}/releases`,
  `${repo}/labels`,
  `${repo}/milestones`,
  `${repo}/languages`,
  `${repo}/forks`,
  `${repo}/stargazers`,
  `${repo}/activities/feeds`,
] as const;

test.describe('A private repository looks like a missing one', () => {
  for (const endpoint of subresources) {
    test(`GET ${endpoint.replace(repo, '…')}`, async ({ api, repositories }) => {
      const existing = await repositories.create();
      const missing = repositories.reserve();

      const forOwner = await api.owner.send('get', endpoint, { path: existing });
      expect(forOwner.status, 'the endpoint works for the owner').toBe(200);

      for (const client of [api.outsider, api.anonymous]) {
        const forExisting = await client.send('get', endpoint, { path: existing });
        const forMissing = await client.send('get', endpoint, { path: missing });
        expect(forExisting.status).toBe(404);
        expect(forExisting).toEqual(forMissing);
      }
    });
  }

  test('POST …/issues', async ({ api, repositories }) => {
    const body = { title: 'Probe' };
    const existing = await repositories.create();
    const missing = repositories.reserve();

    const forExisting = await api.outsider.send('post', `${repo}/issues`, { path: existing, body });
    const forMissing = await api.outsider.send('post', `${repo}/issues`, { path: missing, body });

    expect(forExisting.status).toBe(404);
    expect(forExisting).toEqual(forMissing);
  });
});
