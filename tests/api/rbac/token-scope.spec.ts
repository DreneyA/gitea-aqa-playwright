import { accounts } from '../../../src/config/roles.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

// The owner may do everything here, so any refusal comes from the scope of the token.
const returnScopeErrors = { returnScopeErrors: true };

test('a 403 caused by the token scope is an error, not a result', async ({ api }) => {
  // The reader's token has no admin scope. Without this guard the 403 would look like a role check.
  await expect(api.reader.send('get', '/admin/users', {})).rejects.toThrow(/lacks a scope/);
});

test('a read-only token reads but does not write', async ({ connect, repositories }) => {
  const path = await repositories.create();
  const client = await connect(accounts.owner, ['read:repository'], returnScopeErrors);

  const read = await client.send('get', '/repos/{owner}/{repo}', { path });
  const write = await client.send('patch', '/repos/{owner}/{repo}', {
    path,
    body: { description: 'changed' },
  });

  expect([read.status, write.status]).toEqual([200, 403]);
});

test('an issue token does not open the code', async ({ connect, repositories }) => {
  const path = await repositories.create();
  const client = await connect(accounts.owner, ['write:issue'], returnScopeErrors);

  const issues = await client.send('get', '/repos/{owner}/{repo}/issues', { path });
  const code = await client.send('get', '/repos/{owner}/{repo}/contents/{filepath}', {
    path: { ...path, filepath: 'README.md' },
  });

  expect([issues.status, code.status]).toEqual([200, 403]);
});

test('a public-only token does not reach a private repository', async ({
  connect,
  repositories,
}) => {
  const publicPath = await repositories.create({ private: false });
  const privatePath = await repositories.create({ private: true });
  const client = await connect(
    accounts.owner,
    ['public-only', 'read:repository'],
    returnScopeErrors,
  );

  const visible = await client.send('get', '/repos/{owner}/{repo}', { path: publicPath });
  const hidden = await client.send('get', '/repos/{owner}/{repo}', { path: privatePath });

  expect(visible.status).toBe(200);
  expect(hidden.status).toBe(404);
});

test('an admin without the admin scope cannot use the admin API', async ({ connect }) => {
  const client = await connect(accounts.admin, ['write:user'], returnScopeErrors);

  const { status } = await client.send('get', '/admin/users', {});

  expect(status).toBe(403);
});
