import { accountRoles, accounts } from '../../../src/config/roles.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

test('every role client is signed in as its own account', async ({ api }) => {
  // The whole matrix depends on this: a mixed-up client would make other tests lie.
  for (const role of accountRoles) {
    const user = await api[role].call('get', '/user', {});
    expect(user).toMatchObject({ login: accounts[role].username, is_admin: role === 'admin' });
  }
});
