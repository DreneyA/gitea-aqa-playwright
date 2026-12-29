// https://docs.gitea.com/usage/access-control/permissions: who sees that a team exists.
import type { Role } from '../../../src/config/roles.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

const observers = ['owner', 'writer', 'reader', 'outsider'] as const satisfies readonly Role[];

// writer is in the team, reader is in another team of the same organization.
// An organization member gets 403 instead of 404 for a private team.
const cases = [
  { visibility: 'private', expected: { owner: 200, writer: 200, reader: 403, outsider: 404 } },
  { visibility: 'limited', expected: { owner: 200, writer: 200, reader: 200, outsider: 404 } },
  { visibility: 'public', expected: { owner: 200, writer: 200, reader: 200, outsider: 200 } },
] as const;

for (const { visibility, expected } of cases) {
  test(`a ${visibility} team is visible to the right people`, async ({ api, organizations }) => {
    const org = await organizations.create('public');
    const team = await organizations.createTeam(org, {
      permission: 'read',
      members: ['writer'],
      visibility,
    });
    await organizations.createTeam(org, { permission: 'read', members: ['reader'] });

    const visible = await Promise.all(
      observers.map(async (role) => {
        const { status } = await api[role].send('get', '/teams/{id}', { path: { id: team.id } });
        return [role, status];
      }),
    );

    expect(Object.fromEntries(visible)).toEqual(expected);
  });
}
