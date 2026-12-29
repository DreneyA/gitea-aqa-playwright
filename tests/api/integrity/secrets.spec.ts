import { issueToken } from '../../../src/api/tokens.ts';
import { expect, test } from '../../../src/fixtures/index.ts';

test('passwords and tokens are not stored as plain text', async ({ db, users }) => {
  const user = await users.create();
  const token = await issueToken(user, 'stored-token', ['read:user']);

  const rows = await db.rows<{ row: string }>(
    `SELECT to_jsonb(u)::text AS row FROM "user" u WHERE id = $1
     UNION ALL SELECT to_jsonb(t)::text FROM access_token t WHERE uid = $1`,
    [user.id],
  );

  expect(rows).toHaveLength(2);
  const stored = rows.map(({ row }) => row).join('\n');
  expect(stored).toContain(token.slice(-8));
  expect(stored).not.toContain(token);
  expect(stored).not.toContain(user.password);
});
