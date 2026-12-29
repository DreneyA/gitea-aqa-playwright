import { expect, test } from '../../src/fixtures/index.ts';

test('a 403 caused by the token scope is an error, not a result', async ({ api }) => {
  // The reader's token has no admin scope. Without this guard the 403 would look like a role check.
  await expect(api.reader.send('get', '/admin/users', {})).rejects.toThrow(/lacks a scope/);
});
